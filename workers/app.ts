import { createContext, createRequestHandler, RouterContextProvider } from "react-router";
import { D1DatabaseAdapter } from "~/server/db/adapters/d1";
import {
  getActiveRequestRuntime,
  runWithRequestRuntime,
  type RequestRuntime,
} from "~/server/runtime/requestContext";
import {
  CloudflareEmailProvider,
  UnavailableEmailProvider,
  type CloudflareEmailMode,
} from "~/server/services/email";
import { R2PrivateStorageAdapter } from "~/server/services/privateFiles";
import { PersistentAdapterRateLimiter } from "~/server/services/securityPorts";
import { CloudflareTurnstileVerifier } from "~/server/services/turnstile";

import * as build from "virtual:react-router/server-build";

export interface CloudflareContextValue {
  env: WorkerEnv;
  ctx: {
    waitUntil: (promise: Promise<unknown>) => void;
    passThroughOnException: () => void;
  };
}

export const cloudflareContext = createContext<CloudflareContextValue | null>(null);

export interface WorkerEnv {
  DB: D1Database;
  FILES: R2Bucket;
  EMAIL?: SendEmail;
  POK_STAGE?: string;
  POK_EMAIL_MODE?: string;
  CLOUDFLARE_EMAIL_FROM?: string;
  CLOUDFLARE_EMAIL_VERIFIED_RECIPIENTS?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_ALLOWED_HOSTNAMES?: string;
  POK_TURNSTILE_ENFORCE?: string;
  R2_MAX_UPLOAD_BYTES?: string;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  SHOPIER_PAT?: string;
  SHOPIER_WEBHOOK_TOKEN?: string;
  SHOPIER_WEBHOOK_ENFORCE_HTTPS?: string;
  SHOPIER_API_BASE_URL?: string;
}

const requestHandler = createRequestHandler(build, "production");

function buildPerRequestRuntime(env: WorkerEnv, ctx: ExecutionContext): RequestRuntime {
  const emailMode: CloudflareEmailMode =
    env.POK_EMAIL_MODE === "cloudflare-paid"
      ? "cloudflare-paid"
      : "cloudflare-free-restricted";

  const verifiedRecipients = (env.CLOUDFLARE_EMAIL_VERIFIED_RECIPIENTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const emailProvider = env.EMAIL
    ? new CloudflareEmailProvider({
        binding: env.EMAIL,
        fromAddress: env.CLOUDFLARE_EMAIL_FROM,
        mode: emailMode,
        verifiedRecipients,
      })
    : new UnavailableEmailProvider();

  const adapter = new D1DatabaseAdapter(env.DB, "cloudflare-d1");
  const stage = (env.POK_STAGE || "staging").trim().toLowerCase();
  const allowedHostnames = (env.TURNSTILE_ALLOWED_HOSTNAMES ?? "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);

  return {
    adapter,
    emailProvider,
    storage: new R2PrivateStorageAdapter(env.FILES),
    // Staging ve production Worker ortamlarında Turnstile fail-closed çalışır;
    // D1 `turnstile_used_tokens` üzerinden tekil SHA-256 tekrar kullanım engeli uygular.
    turnstile: new CloudflareTurnstileVerifier({
      secretKey: env.TURNSTILE_SECRET_KEY,
      stage,
      enforceWhenUnconfigured: env.POK_TURNSTILE_ENFORCE !== "false",
      allowLocalBypass: false,
      allowedHostnames,
      adapter,
    }),
    // Worker modül kapsamında global Map kullanmaz; D1 `rate_limit_buckets` ile tüm isolate'lar arasında kalıcıdır.
    rateLimiter: new PersistentAdapterRateLimiter(adapter),
    secrets: {
      POK_STAGE: env.POK_STAGE,
      BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
      BETTER_AUTH_URL: env.BETTER_AUTH_URL,
      TURNSTILE_SITE_KEY: env.TURNSTILE_SITE_KEY,
      TURNSTILE_SECRET_KEY: env.TURNSTILE_SECRET_KEY,
      TURNSTILE_ALLOWED_HOSTNAMES: env.TURNSTILE_ALLOWED_HOSTNAMES,
      POK_TURNSTILE_ENFORCE: env.POK_TURNSTILE_ENFORCE,
      R2_MAX_UPLOAD_BYTES: env.R2_MAX_UPLOAD_BYTES,
      SHOPIER_PAT: env.SHOPIER_PAT,
      SHOPIER_WEBHOOK_TOKEN: env.SHOPIER_WEBHOOK_TOKEN,
      SHOPIER_WEBHOOK_ENFORCE_HTTPS: env.SHOPIER_WEBHOOK_ENFORCE_HTTPS,
      SHOPIER_API_BASE_URL: env.SHOPIER_API_BASE_URL,
    },
    waitUntil: (promise) => ctx.waitUntil(promise),
  };
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    const runtime = buildPerRequestRuntime(env, ctx);
    const contextProvider = new RouterContextProvider();
    contextProvider.set(cloudflareContext, {
      env,
      ctx: {
        waitUntil: ctx.waitUntil.bind(ctx),
        passThroughOnException: ctx.passThroughOnException.bind(ctx),
      },
    });

    try {
      const response = await runWithRequestRuntime(runtime, () => {
        if (!getActiveRequestRuntime()) {
          throw new Error("RequestRuntime başlatılamadı.");
        }
        return requestHandler(request, contextProvider);
      });

      const headers = new Headers(response.headers);
      if (!headers.has("X-Content-Type-Options")) {
        headers.set("X-Content-Type-Options", "nosniff");
      }
      if (!headers.has("X-Frame-Options")) {
        headers.set("X-Frame-Options", "SAMEORIGIN");
      }
      if (!headers.has("Referrer-Policy")) {
        headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
      }
      if (!headers.has("Permissions-Policy")) {
        headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
      }
      const pathname = new URL(request.url).pathname;
      if (
        pathname.startsWith("/panel") ||
        pathname.startsWith("/yonetim") ||
        pathname.startsWith("/api/") ||
        pathname === "/giris" ||
        pathname === "/kayit" ||
        pathname === "/sifremi-unuttum" ||
        pathname === "/sifre-sifirla" ||
        pathname === "/eposta-dogrula" ||
        pathname === "/destek-takip"
      ) {
        headers.set("X-Robots-Tag", "noindex, nofollow");
      }

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    } catch (error) {
      console.error(
        "[POK WORKER] İşlenmeyen istek hatası:",
        error instanceof Error ? error.name : "UnknownError",
      );
      return new Response("Sunucu tarafında geçici bir hata oluştu.", { status: 500 });
    }
  },
};
