import { Form, Link, useActionData, useLoaderData, useNavigation, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, Input } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";
import { getAuth } from "~/server/auth/auth";
import { assertSameOrigin, getClientIp, validatePasswordPolicy } from "~/server/services/security";
import { getRateLimiter } from "~/server/services/securityPorts";

export function meta() {
  return buildPageMeta({
    title: "Yeni Şifre Belirle",
    description: "POK.COM.TR şifre sıfırlama tamamlama ekranı.",
    path: "/sifre-sifirla",
    noIndex: true,
  });
}

export function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  return {
    token: url.searchParams.get("token") ?? "",
  };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { formError: "Güvenlik doğrulaması başarısız." };
  }

  const ip = getClientIp(request);
  const rate = await getRateLimiter().consume(`reset:${ip}`, 15, 60_000);
  if (!rate.allowed) {
    return { formError: `Çok fazla deneme yapıldı. ${rate.retryAfterSeconds} saniye sonra tekrar deneyin.` };
  }

  const formData = await request.formData();
  const token = String(formData.get("token") || "").trim();
  const newPassword = String(formData.get("newPassword") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");

  if (!token) {
    return { formError: "Şifre sıfırlama tokenı eksik veya geçersiz." };
  }

  const fieldErrors: Record<string, string> = {};
  const policyErr = validatePasswordPolicy(newPassword);
  if (policyErr) fieldErrors.newPassword = policyErr;
  if (newPassword !== confirmPassword) fieldErrors.confirmPassword = "Şifreler eşleşmiyor.";

  if (Object.keys(fieldErrors).length > 0) {
    return { fieldErrors };
  }

  const auth = getAuth(request);
  try {
    await auth.api.resetPassword({
      body: {
        newPassword,
        token,
      },
      headers: request.headers,
    });
    return { success: true };
  } catch {
    return {
      formError: "Şifre sıfırlama bağlantısı geçersiz, süresi dolmuş veya daha önce kullanılmış.",
    };
  }
}

export default function SifreSifirlaPage() {
  const { token } = useLoaderData<{ token: string }>();
  const actionData = useActionData<{
    success?: boolean;
    formError?: string;
    fieldErrors?: Record<string, string>;
  }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  return (
    <PublicLayout>
      <section className="max-w-md mx-auto px-4 py-14 space-y-6">
        <div className="space-y-2 text-center">
          <Badge variant="brand">Şifre Yenileme</Badge>
          <h1 className="text-2xl sm:text-3xl font-extrabold">Yeni Şifre Belirle</h1>
        </div>

        <Card>
          <CardBody className="space-y-4">
            {actionData?.success ? (
              <>
                <Alert variant="success" title="Şifreniz Güncellendi">
                  Yeni şifreniz kaydedildi ve önceki tüm açık oturumlarınız güvenlik amacıyla
                  sonlandırıldı.
                </Alert>
                <Link
                  to="/giris"
                  className="inline-flex items-center justify-center w-full py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm"
                >
                  Yeni Şifre ile Giriş Yap
                </Link>
              </>
            ) : !token ? (
              <Alert variant="danger" title="Geçersiz Bağlantı">
                Şifre sıfırlama tokenı bulunamadı. Lütfen{" "}
                <Link to="/sifremi-unuttum" className="underline text-[var(--color-primary)]">
                  Şifremi Unuttum
                </Link>{" "}
                sayfasından yeni bağlantı talep edin.
              </Alert>
            ) : (
              <>
                {actionData?.formError && (
                  <Alert variant="danger" title="İşlem Başarısız">
                    {actionData.formError}
                  </Alert>
                )}

                <Form method="post" noValidate className="space-y-4">
                  <input type="hidden" name="token" value={token} />
                  <Input
                    id="reset-pass"
                    name="newPassword"
                    type="password"
                    label="Yeni Şifre"
                    required
                    autoComplete="new-password"
                    hint="En az 10 karakter; büyük harf, küçük harf ve rakam içermelidir."
                    error={actionData?.fieldErrors?.newPassword}
                  />
                  <Input
                    id="reset-pass2"
                    name="confirmPassword"
                    type="password"
                    label="Yeni Şifre Tekrarı"
                    required
                    autoComplete="new-password"
                    error={actionData?.fieldErrors?.confirmPassword}
                  />
                  <Button type="submit" className="w-full" loading={isSubmitting}>
                    Şifreyi Güncelle
                  </Button>
                </Form>
              </>
            )}
          </CardBody>
        </Card>
      </section>
    </PublicLayout>
  );
}
