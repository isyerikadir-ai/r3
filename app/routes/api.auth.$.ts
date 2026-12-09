import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { getAuth } from "~/server/auth/auth";
import { getLocalDatabase } from "~/server/db/client";
import { consumeEmailVerificationTokenHash } from "~/server/services/customerCode";
import { assertSameOrigin, getClientIp } from "~/server/services/security";
import { getRateLimiter } from "~/server/services/securityPorts";

async function handleAuthRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);

  if (request.method !== "GET" && request.method !== "HEAD") {
    if (!assertSameOrigin(request)) {
      return Response.json(
        { error: "Güvenlik doğrulaması başarısız (Origin uyuşmazlığı)." },
        { status: 403 },
      );
    }

    const rateLimitedPaths = [
      "/api/auth/sign-in/email",
      "/api/auth/sign-up/email",
      "/api/auth/request-password-reset",
      "/api/auth/forget-password",
      "/api/auth/send-verification-email",
    ];
    if (rateLimitedPaths.some((p) => url.pathname.startsWith(p))) {
      const ip = getClientIp(request);
      const decision = await getRateLimiter().consume(`auth:${url.pathname}:${ip}`, 20, 60_000);
      if (!decision.allowed) {
        return Response.json(
          {
            error: "Çok fazla deneme yapıldı. Lütfen biraz sonra tekrar deneyin.",
            retryAfterSeconds: decision.retryAfterSeconds,
          },
          { status: 429 },
        );
      }
    }
  }

  // Tek kullanımlık e-posta doğrulama hash kontrolü
  if (url.pathname === "/api/auth/verify-email") {
    const token = url.searchParams.get("token");
    if (!token) {
      return Response.json({ error: "Doğrulama tokenı eksik." }, { status: 400 });
    }
    const { adapter } = getLocalDatabase();
    const consumed = await consumeEmailVerificationTokenHash(adapter, token);
    if (consumed.status === "already_used") {
      return Response.json(
        { error: "Bu doğrulama bağlantısı daha önce kullanılmış.", code: "TOKEN_ALREADY_USED" },
        { status: 410 },
      );
    }
    if (consumed.status === "expired") {
      return Response.json(
        { error: "Doğrulama bağlantısının süresi dolmuştur.", code: "TOKEN_EXPIRED" },
        { status: 400 },
      );
    }
    if (consumed.status === "not_found") {
      return Response.json(
        { error: "Doğrulama bağlantısı geçersizdir.", code: "INVALID_TOKEN" },
        { status: 400 },
      );
    }
  }

  const auth = getAuth(request);
  return auth.handler(request);
}

export async function loader({ request }: LoaderFunctionArgs) {
  return handleAuthRequest(request);
}

export async function action({ request }: ActionFunctionArgs) {
  return handleAuthRequest(request);
}
