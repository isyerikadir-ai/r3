import { useState } from "react";
import { Form, Link, redirect, useActionData, useLoaderData, useNavigation, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, Checkbox, Input, TurnstileWidget } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";
import { getAuth } from "~/server/auth/auth";
import { getAuthenticatedContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { users } from "~/server/db/schema";
import { assertSameOrigin, getClientIp, recordAuditLog, sha256Hex } from "~/server/services/security";
import { getRateLimiter, getTurnstileSiteKey, getTurnstileVerifier } from "~/server/services/securityPorts";
import { eq } from "drizzle-orm";

export function meta() {
  return buildPageMeta({
    title: "Giriş Yap",
    description: "POK.COM.TR müşteri paneli giriş ekranı.",
    path: "/giris",
    noIndex: true,
  });
}

function sanitizeRedirectTarget(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/panel";
  }
  return raw;
}

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await getAuthenticatedContext(request);
  const url = new URL(request.url);
  const redirectTo = sanitizeRedirectTarget(url.searchParams.get("redirectTo"));
  if (ctx) {
    throw redirect(redirectTo);
  }
  return { redirectTo, turnstileSiteKey: getTurnstileSiteKey() };
}

interface LoginActionResult {
  formError?: string;
  needsVerificationEmail?: string;
  resent?: boolean;
  fieldErrors?: Record<string, string>;
}

export async function action({ request }: ActionFunctionArgs): Promise<LoginActionResult | Response> {
  if (!assertSameOrigin(request)) {
    return { formError: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }

  const formData = await request.formData();
  const intent = String(formData.get("intent") || "login");
  const ip = getClientIp(request);

  const rate = await getRateLimiter().consume(`login:${ip}`, 20, 60_000);
  if (!rate.allowed) {
    return { formError: `Çok fazla deneme yapıldı. ${rate.retryAfterSeconds} saniye sonra tekrar deneyin.` };
  }

  const turnstile = await getTurnstileVerifier().verify(
    formData.get("cf-turnstile-response")?.toString(),
    ip,
    { expectedAction: "login", request },
  );
  if (!turnstile.success) {
    return { formError: "Bot doğrulaması başarısız oldu." };
  }

  const auth = getAuth(request);

  if (intent === "resend-verification") {
    const email = String(formData.get("email") || "").trim().toLowerCase();
    if (!email) return { formError: "E-posta adresi gereklidir." };
    try {
      await auth.api.sendVerificationEmail({
        body: { email, callbackURL: "/eposta-dogrula" },
        headers: request.headers,
      });
      return {
        needsVerificationEmail: email,
        resent: true,
      };
    } catch {
      return {
        needsVerificationEmail: email,
        formError: "Doğrulama e-postası gönderilemedi.",
      };
    }
  }

  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const rememberMe = formData.get("rememberMe") === "on";
  const redirectTo = sanitizeRedirectTarget(formData.get("redirectTo")?.toString() ?? null);

  const fieldErrors: Record<string, string> = {};
  if (!email.includes("@")) fieldErrors.email = "Geçerli bir e-posta adresi girin.";
  if (password.length < 1) fieldErrors.password = "Lütfen şifrenizi girin.";
  if (Object.keys(fieldErrors).length > 0) {
    return { fieldErrors };
  }

  const acctRate = await getRateLimiter().consume(
    `login-acct:${sha256Hex(email).slice(0, 16)}`,
    15,
    60_000,
  );
  if (!acctRate.allowed) {
    return {
      formError: `Bu hesap için çok fazla deneme yapıldı. ${acctRate.retryAfterSeconds} saniye sonra tekrar deneyin.`,
    };
  }

  const res = await auth.api.signInEmail({
    body: {
      email,
      password,
      rememberMe,
    },
    headers: request.headers,
    asResponse: true,
  });

  if (!res.ok) {
    const payload = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
    const { db } = getLocalDatabase();

    await recordAuditLog(db, {
      action: "USER_LOGIN_FAILED",
      targetType: "email",
      targetId: email,
      details: { status: res.status, code: payload.code ?? "UNKNOWN" },
      request,
    });

    if (res.status === 403) {
      const [u] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (u?.accountStatus === "suspended") {
        return { formError: "Hesabınız askıya alınmıştır. Lütfen destek ekibiyle iletişime geçin." };
      }
      if (u?.accountStatus === "deleted") {
        return { formError: "Bu hesap kapatılmıştır." };
      }
      return {
        formError: "Giriş yapabilmek için önce e-posta adresinizi doğrulamanız gerekmektedir.",
        needsVerificationEmail: email,
      };
    }

    return { formError: "E-posta adresi veya şifre hatalı." };
  }

  const { db } = getLocalDatabase();
  const [u] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (u) {
    await recordAuditLog(db, {
      actorUserId: u.id,
      actorRole: u.role,
      action: "USER_LOGIN_SUCCESS",
      targetType: "user",
      targetId: u.id,
      request,
    });
  }

  const headers = new Headers();
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const cookie of setCookie) {
    // "Beni hatırla" işaretli değilse çerezi tarayıcı oturumuyla sınırla
    const finalCookie = rememberMe
      ? cookie
      : cookie.replace(/;\s*Max-Age=\d+/gi, "").replace(/;\s*Expires=[^;]+/gi, "");
    headers.append("Set-Cookie", finalCookie);
  }
  if (setCookie.length === 0) {
    const fallback = res.headers.get("set-cookie");
    if (fallback) headers.append("Set-Cookie", fallback);
  }

  return redirect(redirectTo, { headers });
}

export default function GirisPage() {
  const { redirectTo, turnstileSiteKey } = useLoaderData<{
    redirectTo: string;
    turnstileSiteKey: string | null;
  }>();
  const actionData = useActionData<LoginActionResult>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const [rememberMe, setRememberMe] = useState(true);

  return (
    <PublicLayout>
      <section className="max-w-md mx-auto px-4 py-14 space-y-6">
        <div className="space-y-2 text-center">
          <Badge variant="brand">Müşteri Girişi</Badge>
          <h1 className="text-2xl sm:text-3xl font-extrabold">Hesabınıza Giriş Yapın</h1>
        </div>

        {actionData?.resent && (
          <Alert variant="success" title="Doğrulama E-postası Hazırlandı">
            <strong>{actionData.needsVerificationEmail}</strong> için yeni doğrulama bağlantısı
            hazırlandı.
          </Alert>
        )}

        <Card>
          <CardBody>
            {actionData?.formError && (
              <Alert variant="danger" title="Giriş Yapılamadı" className="mb-4">
                {actionData.formError}
              </Alert>
            )}

            {actionData?.needsVerificationEmail && !actionData.resent && (
              <Form method="post" className="mb-4">
                <input type="hidden" name="intent" value="resend-verification" />
                <input type="hidden" name="email" value={actionData.needsVerificationEmail} />
                <Button type="submit" variant="outline" size="sm" loading={isSubmitting}>
                  Doğrulama E-postasını Tekrar Gönder
                </Button>
              </Form>
            )}

            <Form method="post" noValidate className="space-y-4">
              <input type="hidden" name="intent" value="login" />
              <input type="hidden" name="redirectTo" value={redirectTo} />

              <Input
                id="login-email"
                name="email"
                type="email"
                label="E-posta Adresi"
                required
                autoComplete="email"
                error={actionData?.fieldErrors?.email}
              />

              <Input
                id="login-password"
                name="password"
                type="password"
                label="Şifre"
                required
                autoComplete="current-password"
                error={actionData?.fieldErrors?.password}
              />

              <div className="flex items-center justify-between gap-2">
                <Checkbox
                  id="login-remember"
                  name="rememberMe"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  label="Beni hatırla"
                />
                <Link
                  to="/sifremi-unuttum"
                  className="text-xs text-[var(--color-primary)] hover:underline shrink-0"
                >
                  Şifremi Unuttum
                </Link>
              </div>

              <TurnstileWidget siteKey={turnstileSiteKey} action="login" />

              <Button type="submit" className="w-full" loading={isSubmitting}>
                Giriş Yap
              </Button>
            </Form>

            <p className="text-xs text-center text-[var(--color-text-muted)] mt-4">
              Hesabınız yok mu?{" "}
              <Link to="/kayit" className="text-[var(--color-primary)] font-medium hover:underline">
                Kayıt Ol
              </Link>
            </p>
          </CardBody>
        </Card>
      </section>
    </PublicLayout>
  );
}
