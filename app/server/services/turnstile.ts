import type { IDatabaseAdapter } from "~/server/db/ports";
import type {
  ITurnstileVerifier,
  TurnstileResult,
  TurnstileVerifyOptions,
} from "~/server/services/securityPorts";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TOKEN_REPLAY_TTL_MS = 10 * 60_000; // Turnstile 5 dk geçerlidir; hash 10 dk saklanıp TTL temizlenir

export interface SiteverifyApiResponse {
  success: boolean;
  "error-codes"?: string[];
  challenge_ts?: string;
  hostname?: string;
  action?: string;
  cdata?: string;
}

export interface CloudflareTurnstileOptions {
  secretKey?: string | null;
  stage?: string | null;
  enforceWhenUnconfigured?: boolean;
  allowLocalBypass?: boolean;
  allowedHostnames?: string[];
  adapter?: IDatabaseAdapter | null;
  fetchImpl?: typeof fetch;
}

async function sha256HexWeb(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Cloudflare Turnstile sunucu tarafı `siteverify` doğrulayıcısı:
 * - İstemciden gelen tokenı yalnızca sunucuda `TURNSTILE_SECRET_KEY` ile doğrular.
 * - `success` yanında beklenen `hostname` ve sunucu taraflı belirlenen `action` alanlarını doğrular.
 * - Ham token yerine yalnızca SHA-256 hash değerini D1/SQLite (`turnstile_used_tokens`) üzerinde
 *   tekil kayıtla kilitleyerek farklı Worker istekleri/isolate'lar arasındaki eşzamanlı tekrar kullanımı engeller.
 * - Staging ve production ortamlarında (`POK_STAGE=staging|production` veya `POK_TURNSTILE_ENFORCE=true`)
 *   secret eksikse işlem fail-closed olarak kapatılır; sessizce geçilmesine izin verilmez.
 */
export class CloudflareTurnstileVerifier implements ITurnstileVerifier {
  private readonly secretKey: string | null;
  private readonly stage: string;
  private readonly enforceWhenUnconfigured: boolean;
  private readonly allowLocalBypass: boolean;
  private readonly allowedHostnames: string[];
  private readonly adapter: IDatabaseAdapter | null;
  private readonly fetchImpl: typeof fetch;
  private readonly memoryFallbackTokens = new Set<string>();

  constructor(options?: CloudflareTurnstileOptions) {
    this.secretKey = options?.secretKey?.trim() || null;
    this.stage = (options?.stage ?? "").trim().toLowerCase();
    this.enforceWhenUnconfigured = options?.enforceWhenUnconfigured ?? false;
    this.allowLocalBypass = options?.allowLocalBypass ?? false;
    this.allowedHostnames = (options?.allowedHostnames ?? [])
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
    this.adapter = options?.adapter ?? null;
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  isConfigured(): boolean {
    return Boolean(this.secretKey);
  }

  private resolveExpectedHostnames(options?: TurnstileVerifyOptions): string[] {
    const out = new Set<string>(this.allowedHostnames);
    if (options?.expectedHostnames) {
      for (const host of options.expectedHostnames) {
        const clean = host.trim().toLowerCase();
        if (clean) out.add(clean);
      }
    }
    if (options?.request) {
      try {
        const reqHost = new URL(options.request.url).hostname.trim().toLowerCase();
        if (reqHost) out.add(reqHost);
      } catch {
        // Geçersiz URL yutulur
      }
    }
    return Array.from(out);
  }

  async verify(
    token: string | null | undefined,
    remoteIp: string,
    options?: TurnstileVerifyOptions,
  ): Promise<TurnstileResult> {
    const isProtectedEnv =
      this.stage === "staging" || this.stage === "production" || this.enforceWhenUnconfigured;

    if (!this.secretKey) {
      if (isProtectedEnv || !this.allowLocalBypass) {
        return {
          success: false,
          reason:
            "Turnstile gizli anahtarı (TURNSTILE_SECRET_KEY) yapılandırılmadığı için staging/üretim doğrulaması kapalıdır.",
        };
      }
      return { success: true };
    }

    const cleanToken = (token ?? "").trim();
    if (!cleanToken) {
      return { success: false, reason: "Bot doğrulama tokenı (cf-turnstile-response) eksik." };
    }

    const expectedAction = options?.expectedAction?.trim() || "";
    const expectedHostnames = this.resolveExpectedHostnames(options);
    const tokenHash = await sha256HexWeb(cleanToken);

    // 1) Eşzamanlı ve çoklu Worker isteklerinde kalıcı tekil hash kilidi (D1 / SQLite)
    if (this.adapter) {
      const claim = await this.adapter.claimTurnstileTokenHash({
        tokenHash,
        action: expectedAction || "default",
        hostname: expectedHostnames[0] ?? null,
        ttlMs: TOKEN_REPLAY_TTL_MS,
      });
      if (claim === "already_used") {
        return {
          success: false,
          reason: "Turnstile tokenı daha önce kullanılmıştır (tekrar engellendi).",
        };
      }
    } else {
      if (this.memoryFallbackTokens.has(tokenHash)) {
        return {
          success: false,
          reason: "Turnstile tokenı daha önce kullanılmıştır (tekrar engellendi).",
        };
      }
      this.memoryFallbackTokens.add(tokenHash);
      if (this.memoryFallbackTokens.size > 1000) {
        const first = this.memoryFallbackTokens.values().next().value;
        if (first) this.memoryFallbackTokens.delete(first);
      }
    }

    try {
      const idempotencyKey = crypto.randomUUID();
      const body = new URLSearchParams({
        secret: this.secretKey,
        response: cleanToken,
        remoteip: remoteIp,
        idempotency_key: idempotencyKey,
      });

      const response = await this.fetchImpl(SITEVERIFY_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
      });

      if (!response.ok) {
        // Ağ veya 5xx hatasında doğrulanmamış kilidi serbest bırak.
        if (this.adapter) await this.adapter.releaseTurnstileTokenHash(tokenHash);
        return {
          success: false,
          reason: `Turnstile Siteverify yanıt hatası (HTTP ${response.status}).`,
        };
      }

      const result = (await response.json()) as SiteverifyApiResponse;
      if (!result.success) {
        const codes = result["error-codes"]?.join(", ") || "verification-failed";
        return {
          success: false,
          reason: `Bot doğrulaması başarısız (${codes}).`,
        };
      }

      // Beklenen sunucu taraflı action doğrulaması
      if (expectedAction) {
        const actualAction = (result.action ?? "").trim();
        if (actualAction !== expectedAction) {
          return {
            success: false,
            reason: `Turnstile aksiyon (action) uyuşmazlığı: beklenen '${expectedAction}'.`,
          };
        }
      }

      // Beklenen hostname doğrulaması
      if (expectedHostnames.length > 0) {
        const actualHost = (result.hostname ?? "").trim().toLowerCase();
        if (!actualHost || !expectedHostnames.includes(actualHost)) {
          return {
            success: false,
            reason: "Turnstile alan adı (hostname) uyuşmazlığı nedeniyle doğrulama reddedildi.",
          };
        }
      }

      return { success: true };
    } catch {
      if (this.adapter) {
        await this.adapter.releaseTurnstileTokenHash(tokenHash).catch(() => undefined);
      }
      return {
        success: false,
        reason: "Turnstile doğrulama servisine bağlanılamadı.",
      };
    }
  }
}
