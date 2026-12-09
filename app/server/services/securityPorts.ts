export interface TurnstileResult {
  success: boolean;
  reason?: string;
}

export interface ITurnstileVerifier {
  verify(token: string | null | undefined, remoteIp: string): Promise<TurnstileResult>;
}

/**
 * Aşama 7'de Cloudflare Turnstile `siteverify` API'sine bağlanacak arayüzün yerel karşılığı.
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
 * Brute-force denemelerine karşı yerel hız sınırlayıcı.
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
}

const globalRateLimiter = new InMemoryRateLimiter();
const globalTurnstile = new LocalTurnstileVerifier();

export function getRateLimiter(): IRateLimiter {
  return globalRateLimiter;
}

export function getTurnstileVerifier(): ITurnstileVerifier {
  return globalTurnstile;
}
