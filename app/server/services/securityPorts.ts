import type { IDatabaseAdapter } from "~/server/db/ports";
import { getNodeLocalDatabase, getNodeLocalStorage } from "~/server/runtime/localFallback";
import { getActiveRequestRuntime, readServerSecret } from "~/server/runtime/requestContext";
import type { IPrivateStorage } from "~/server/services/privateFiles";
import { CloudflareTurnstileVerifier } from "~/server/services/turnstile";

export interface TurnstileResult {
  success: boolean;
  reason?: string;
}

export interface TurnstileVerifyOptions {
  expectedAction?: string;
  expectedHostnames?: string[];
  request?: Request;
}

export interface ITurnstileVerifier {
  verify(
    token: string | null | undefined,
    remoteIp: string,
    options?: TurnstileVerifyOptions,
  ): Promise<TurnstileResult>;
}

/**
 * Yalnızca açık birim testleri için yedek doğrulayıcı.
 */
export class LocalTurnstileVerifier implements ITurnstileVerifier {
  async verify(
    _token: string | null | undefined,
    _remoteIp: string,
    _options?: TurnstileVerifyOptions,
  ): Promise<TurnstileResult> {
    return { success: true };
  }
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface IRateLimiter {
  consume(key: string, maxRequests: number, windowMs: number): Promise<RateLimitDecision>;
}

const DEFAULT_IN_MEMORY_MAX_BUCKETS = 10_000;

/**
 * Süresi dolmuş kayıtları temizleyen ve üst sınırla bellek büyümesini önleyen yedek hız sınırlayıcı.
 * Çoklu Cloudflare Worker isolate'ları arasında paylaşım için üretim/staging ortamında
 * `PersistentAdapterRateLimiter` (D1 `rate_limit_buckets`) veya Durable Objects kullanılır.
 */
export class InMemoryRateLimiter implements IRateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  private readonly maxEntries: number;

  constructor(maxEntries = DEFAULT_IN_MEMORY_MAX_BUCKETS) {
    this.maxEntries = maxEntries;
  }

  private prune(now: number) {
    for (const [key, entry] of this.buckets) {
      if (entry.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
    while (this.buckets.size >= this.maxEntries) {
      const oldestKey = this.buckets.keys().next().value;
      if (!oldestKey) break;
      this.buckets.delete(oldestKey);
    }
  }

  async consume(key: string, maxRequests: number, windowMs: number): Promise<RateLimitDecision> {
    const now = Date.now();
    const current = this.buckets.get(key);
    if (!current || current.resetAt <= now) {
      if (this.buckets.size >= this.maxEntries) {
        this.prune(now);
      }
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, remaining: Math.max(0, maxRequests - 1), retryAfterSeconds: 0 };
    }
    if (current.count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      };
    }
    current.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - current.count),
      retryAfterSeconds: 0,
    };
  }

  size(): number {
    return this.buckets.size;
  }

  clear() {
    this.buckets.clear();
  }
}

/**
 * Veritabanı (`IDatabaseAdapter` -> D1 `rate_limit_buckets` veya yerel SQLite) üzerinden
 * Worker isolate'ları arasında kalıcı ve atomik sayaç tutan hız sınırlayıcı.
 */
export class PersistentAdapterRateLimiter implements IRateLimiter {
  private readonly adapter: IDatabaseAdapter;

  constructor(adapter: IDatabaseAdapter) {
    this.adapter = adapter;
  }

  async consume(key: string, maxRequests: number, windowMs: number): Promise<RateLimitDecision> {
    return this.adapter.consumeRateLimitBucket(key, maxRequests, windowMs);
  }
}

const fallbackMemoryRateLimiter = new InMemoryRateLimiter();
let testTurnstileOverride: ITurnstileVerifier | null = null;

export function getRateLimiter(): IRateLimiter {
  const active = getActiveRequestRuntime();
  if (active) {
    return active.rateLimiter;
  }
  const { adapter } = getNodeLocalDatabase();
  return new PersistentAdapterRateLimiter(adapter);
}

export function getTurnstileVerifier(): ITurnstileVerifier {
  if (testTurnstileOverride) {
    return testTurnstileOverride;
  }
  const active = getActiveRequestRuntime();
  if (active) {
    return active.turnstile;
  }

  const stage = (readServerSecret("POK_STAGE") || "").trim().toLowerCase();
  const isVitest = readServerSecret("VITEST") === "true";
  const enforceFlag = readServerSecret("POK_TURNSTILE_ENFORCE");
  const allowBypassFlag = readServerSecret("POK_TURNSTILE_ALLOW_LOCAL_BYPASS") === "true";
  const allowedHostnames = (readServerSecret("TURNSTILE_ALLOWED_HOSTNAMES") ?? "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);

  const allowLocalBypass =
    stage !== "staging" &&
    stage !== "production" &&
    enforceFlag !== "true" &&
    (isVitest || allowBypassFlag);

  const { adapter } = getNodeLocalDatabase();

  return new CloudflareTurnstileVerifier({
    secretKey: readServerSecret("TURNSTILE_SECRET_KEY"),
    stage: stage || (isVitest ? "test" : "local-dev"),
    enforceWhenUnconfigured: enforceFlag === "true" || !allowLocalBypass,
    allowLocalBypass,
    allowedHostnames,
    adapter,
  });
}

export function getTurnstileSiteKey(): string | null {
  const key = readServerSecret("TURNSTILE_SITE_KEY")?.trim();
  return key || null;
}

export function getPrivateStorage(): IPrivateStorage {
  const active = getActiveRequestRuntime();
  if (active) {
    return active.storage;
  }
  return getNodeLocalStorage();
}

export function setTurnstileVerifierForTests(verifier: ITurnstileVerifier | null): void {
  testTurnstileOverride = verifier;
}

export function resetRateLimiterForTests(): void {
  fallbackMemoryRateLimiter.clear();
}
