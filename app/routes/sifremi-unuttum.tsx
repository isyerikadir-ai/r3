import { Form, Link, useActionData, useLoaderData, useNavigation, type ActionFunctionArgs } from "react-router";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, Input, TurnstileWidget } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";
import { getAuth } from "~/server/auth/auth";
import { assertSameOrigin, getClientIp, sha256Hex } from "~/server/services/security";
import { getRateLimiter, getTurnstileSiteKey, getTurnstileVerifier } from "~/server/services/securityPorts";

export function loader() {
  return { turnstileSiteKey: getTurnstileSiteKey() };
}

export function meta() {
  return buildPageMeta({
    title: "Şifremi Unuttum",
    description: "POK.COM.TR şifre sıfırlama talebi ekranı.",
    path: "/sifremi-unuttum",
    noIndex: true,
  });
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Güvenlik doğrulaması başarısız." };
  }

  const formData = await request.formData();
  const ip = getClientIp(request);
  const rate = await getRateLimiter().consume(`forgot:${ip}`, 10, 60_000);
  if (!rate.allowed) {
    return { error: `Çok fazla istek. ${rate.retryAfterSeconds} saniye sonra tekrar deneyin.` };
  }

  const turnstile = await getTurnstileVerifier().verify(
    formData.get("cf-turnstile-response")?.toString(),
    ip,
    { expectedAction: "password_reset", request },
  );
  if (!turnstile.success) {
    return { error: "Bot doğrulaması başarısız oldu." };
  }

  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (!email.includes("@")) {
    return { emailError: "Lütfen geçerli bir e-posta adresi girin." };
  }

  const acctRate = await getRateLimiter().consume(
    `forgot-acct:${sha256Hex(email).slice(0, 16)}`,
    10,
    60_000,
  );
  if (!acctRate.allowed) {
    return { error: `Çok fazla istek. ${acctRate.retryAfterSeconds} saniye sonra tekrar deneyin.` };
  }

  const auth = getAuth(request);
  try {
    await auth.api.requestPasswordReset({
      body: {
        email,
        redirectTo: "/sifre-sifirla",
      },
      headers: request.headers,
    });
  } catch {
    // Hesap varlığını açığa çıkarmamak için aynı tarafsız yanıt dönülür
  }

  return {
    submitted: true,
  };
}

export default function SifremiUnuttumPage() {
  const { turnstileSiteKey } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ submitted?: boolean; error?: string; emailError?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  return (
    <PublicLayout>
      <section className="max-w-md mx-auto px-4 py-14 space-y-6">
        <div className="space-y-2 text-center">
          <Badge variant="brand">Hesap Kurtarma</Badge>
          <h1 className="text-2xl sm:text-3xl font-extrabold">Şifremi Unuttum</h1>
          <p className="text-xs text-[var(--color-text-muted)]">
            Kayıtlı e-posta adresinizi girin; şifre sıfırlama bağlantısı gönderelim.
          </p>
        </div>

        <Card>
          <CardBody className="space-y-4">
            {actionData?.submitted ? (
              <Alert variant="success" title="Talep Alındı">
                Eğer girdiğiniz e-posta adresi sistemimizde kayıtlıysa, tek kullanımlık şifre sıfırlama
                bağlantısı gönderilmiştir.
              </Alert>
            ) : (
              <>
                {actionData?.error && (
                  <Alert variant="danger" title="Hata">
                    {actionData.error}
                  </Alert>
                )}

                <Form method="post" noValidate className="space-y-4">
                  <Input
                    id="forgot-email"
                    name="email"
                    type="email"
                    label="E-posta Adresi"
                    required
                    autoComplete="email"
                    error={actionData?.emailError}
                  />
                  <TurnstileWidget siteKey={turnstileSiteKey} action="password_reset" />
                  <Button type="submit" className="w-full" loading={isSubmitting}>
                    Sıfırlama Bağlantısı Gönder
                  </Button>
                </Form>
              </>
            )}

            <p className="text-xs text-center text-[var(--color-text-muted)]">
              <Link to="/giris" className="text-[var(--color-primary)] hover:underline">
                Giriş ekranına dön
              </Link>
            </p>
          </CardBody>
        </Card>
      </section>
    </PublicLayout>
  );
}
