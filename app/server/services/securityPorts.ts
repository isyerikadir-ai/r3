import { getNodeLocalStorage } from "~/server/runtime/localFallback";
import { getActiveRequestRuntime, readServerSecret } from "~/server/runtime/requestContext";
import type { IPrivateStorage } from "~/server/services/privateFiles";
import { CloudflareTurnstileVerifier } from "~/server/services/turnstile";

export interface TurnstileResult {
  success: boolean;
  reason?: string;
}

export interface ITurnstileVerifier {
  verify(token: string | null | undefined, remoteIp: string): Promise<TurnstileResult>;
}

/**
 * Yalnızca açık test override'ı için yedek doğrulayıcı.
 */
export class LocalTurnstileVerifier implements ITurnstileVerifier {
  async verify(_token: string | null | undefined, _remoteIp: string): Promise<TurnstileResult> {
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

/**
 * Brute-force denemelerine karşı hız sınırlayıcı.
 */
export class InMemoryRateLimiter implements IRateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();

  async consume(key: string, maxRequests: number, windowMs: number): Promise<RateLimitDecision> {
    const now = Date.now();
    const current = this.buckets.get(key);
    if (!current || current.resetAt <= now) {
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

  clear() {
    this.buckets.clear();
  }
}

const globalRateLimiter = new InMemoryRateLimiter();
let testTurnstileOverride: ITurnstileVerifier | null = null;

export function getRateLimiter(): IRateLimiter {
  const active = getActiveRequestRuntime();
  if (active) {
    return active.rateLimiter;
  }
  return globalRateLimiter;
}

export function getTurnstileVerifier(): ITurnstileVerifier {
  if (testTurnstileOverride) {
    return testTurnstileOverride;
  }
  const active = getActiveRequestRuntime();
  if (active) {
    return active.turnstile;
  }
  return new CloudflareTurnstileVerifier({
    secretKey: readServerSecret("TURNSTILE_SECRET_KEY"),
    enforceWhenUnconfigured: readServerSecret("POK_TURNSTILE_ENFORCE") === "true",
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
  globalRateLimiter.clear();
}
