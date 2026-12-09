import type { ITurnstileVerifier, TurnstileResult } from "~/server/services/securityPorts";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export interface SiteverifyApiResponse {
  success: boolean;
  "error-codes"?: string[];
  challenge_ts?: string;
  hostname?: string;
}

export interface CloudflareTurnstileOptions {
  secretKey?: string | null;
  enforceWhenUnconfigured?: boolean;
  fetchImpl?: typeof fetch;
}

/**
 * Cloudflare Turnstile sunucu tarafı `siteverify` doğrulayıcısı.
 * - Token istemciden alınıp yalnızca sunucuda `SECRET_KEY` ile doğrulanır.
 * - Her token tek kullanımlıktır ve Cloudflare tarafında en fazla 5 dakika geçerlidir.
 * - Aynı izole içinde tekrar kullanım da ek olarak engellenir.
 */
export class CloudflareTurnstileVerifier implements ITurnstileVerifier {
  private readonly secretKey: string | null;
  private readonly enforceWhenUnconfigured: boolean;
  private readonly fetchImpl: typeof fetch;
  private readonly consumedTokens = new Set<string>();

  constructor(options?: CloudflareTurnstileOptions) {
    this.secretKey = options?.secretKey?.trim() || null;
    this.enforceWhenUnconfigured = options?.enforceWhenUnconfigured ?? false;
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  isConfigured(): boolean {
    return Boolean(this.secretKey);
  }

  async verify(token: string | null | undefined, remoteIp: string): Promise<TurnstileResult> {
    const cleanToken = (token ?? "").trim();

    if (!this.secretKey) {
      if (this.enforceWhenUnconfigured) {
        return {
          success: false,
          reason: "Turnstile gizli anahtarı (TURNSTILE_SECRET_KEY) yapılandırılmadığı için doğrulama engellendi.",
        };
      }
      // Yerel test/geliştirme modunda secret henüz yoksa akış engellenmez.
      return { success: true };
    }

    if (!cleanToken) {
      return { success: false, reason: "Bot doğrulama tokenı (cf-turnstile-response) eksik." };
    }

    if (this.consumedTokens.has(cleanToken)) {
      return { success: false, reason: "Turnstile tokenı daha önce kullanılmıştır (tekrar engellendi)." };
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

      this.consumedTokens.add(cleanToken);
      if (this.consumedTokens.size > 1000) {
        const first = this.consumedTokens.values().next().value;
        if (first) this.consumedTokens.delete(first);
      }

      return { success: true };
    } catch {
      return {
        success: false,
        reason: "Turnstile doğrulama servisine bağlanılamadı.",
      };
    }
  }
}
