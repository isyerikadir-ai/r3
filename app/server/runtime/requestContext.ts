import { AsyncLocalStorage } from "node:async_hooks";
import type { IDatabaseAdapter } from "~/server/db/ports";
import type { IEmailProvider } from "~/server/services/email";
import type { IPrivateStorage } from "~/server/services/privateFiles";
import type { IRateLimiter, ITurnstileVerifier } from "~/server/services/securityPorts";

export interface RequestRuntime {
  adapter: IDatabaseAdapter;
  emailProvider: IEmailProvider;
  storage: IPrivateStorage;
  turnstile: ITurnstileVerifier;
  rateLimiter: IRateLimiter;
  secrets: Record<string, string | undefined>;
  waitUntil?: (promise: Promise<unknown>) => void;
}

const runtimeStorage = new AsyncLocalStorage<RequestRuntime>();

/**
 * Cloudflare Workers ortamında her istek için izole bağlam (`env.DB`, `env.FILES`, `env.EMAIL`, Secrets)
 * başlatır. Global modül kapsamına veritabanı bağlantısı veya gizli anahtar koymaz.
 */
export function runWithRequestRuntime<T>(runtime: RequestRuntime, fn: () => T): T {
  return runtimeStorage.run(runtime, fn);
}

export function getActiveRequestRuntime(): RequestRuntime | null {
  return runtimeStorage.getStore() ?? null;
}

export function readServerSecret(key: string): string | undefined {
  const active = runtimeStorage.getStore();
  if (active && key in active.secrets) {
    return active.secrets[key];
  }
  if (typeof globalThis !== "undefined" && "process" in globalThis) {
    const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process;
    return proc?.env?.[key];
  }
  return undefined;
}
