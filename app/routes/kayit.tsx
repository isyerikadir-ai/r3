import { useState } from "react";
import { eq } from "drizzle-orm";
import { Form, Link, redirect, useActionData, useLoaderData, useNavigation, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { z } from "zod";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, Checkbox, Input, TurnstileWidget } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";
import { getAuth } from "~/server/auth/auth";
import { getAuthenticatedContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { users } from "~/server/db/schema";
import {
  assertSameOrigin,
  getClientIp,
  recordAuditLog,
  recordConsent,
  validatePasswordPolicy,
} from "~/server/services/security";
import { getRateLimiter, getTurnstileSiteKey, getTurnstileVerifier } from "~/server/services/securityPorts";

export function meta() {
  return buildPageMeta({
    title: "Kayıt Ol",
    description: "POK.COM.TR müşteri hesabı oluşturma ekranı.",
    path: "/kayit",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await getAuthenticatedContext(request);
  if (ctx) {
    throw redirect("/panel");
  }
  return { turnstileSiteKey: getTurnstileSiteKey() };
}

const RegisterSchema = z.object({
  firstName: z.string().trim().min(2, "Ad en az 2 karakter olmalıdır.").max(60),
  lastName: z.string().trim().min(2, "Soyad en az 2 karakter olmalıdır.").max(60),
  email: z.string().trim().email("Geçerli bir e-posta adresi girin.").toLowerCase(),
  password: z.string().min(10, "Şifre en az 10 karakter olmalıdır.").max(128),
  passwordConfirm: z.string(),
  termsAccepted: z.boolean().refine((v) => v, "Hizmet şartlarını onaylamanız gerekir."),
  kvkkAck: z.boolean().refine((v) => v, "KVKK aydınlatma bilgilendirmesini okuduğunuzu onaylayın."),
  marketingConsent: z.boolean().optional(),
});

interface ActionResult {
  ok?: boolean;
  registeredEmail?: string;
  resent?: boolean;
  formError?: string;
  fieldErrors?: Record<string, string>;
}

export async function action({ request }: ActionFunctionArgs): Promise<ActionResult> {
  if (!assertSameOrigin(request)) {
    return { formError: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }

  const formData = await request.formData();
  const intent = String(formData.get("intent") || "register");

  const ip = getClientIp(request);
  const rate = await getRateLimiter().consume(`register:${ip}`, 15, 60_000);
  if (!rate.allowed) {
    return { formError: `Çok fazla deneme yaptınız. ${rate.retryAfterSeconds} saniye sonra tekrar deneyin.` };
  }

  const turnstile = await getTurnstileVerifier().verify(
    formData.get("cf-turnstile-response")?.toString(),
    ip,
    { expectedAction: "register", request },
  );
  if (!turnstile.success) {
    return { formError: "Bot doğrulaması başarısız oldu." };
  }

  const auth = getAuth(request);

  if (intent === "resend") {
    const email = String(formData.get("email") || "").trim().toLowerCase();
    if (!email) {
      return { formError: "Tekrar gönderim için e-posta adresi gereklidir." };
    }
    try {
      await auth.api.sendVerificationEmail({
        body: { email, callbackURL: "/eposta-dogrula" },
        headers: request.headers,
      });
      return {
        ok: true,
        registeredEmail: email,
        resent: true,
      };
    } catch {
      return {
        registeredEmail: email,
        formError: "Doğrulama e-postası gönderilemedi. Lütfen biraz sonra tekrar deneyin.",
      };
    }
  }

  const raw = {
    firstName: String(formData.get("firstName") || ""),
    lastName: String(formData.get("lastName") || ""),
    email: String(formData.get("email") || ""),
    password: String(formData.get("password") || ""),
    passwordConfirm: String(formData.get("passwordConfirm") || ""),
    termsAccepted: formData.get("termsAccepted") === "on",
    kvkkAck: formData.get("kvkkAck") === "on",
    marketingConsent: formData.get("marketingConsent") === "on",
  };

  const parsed = RegisterSchema.safeParse(raw);
  const fieldErrors: Record<string, string> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
  }

  const passwordIssue = validatePasswordPolicy(raw.password);
  if (passwordIssue && !fieldErrors.password) {
    fieldErrors.password = passwordIssue;
  }
  if (raw.password !== raw.passwordConfirm && !fieldErrors.passwordConfirm) {
    fieldErrors.passwordConfirm = "Şifreler eşleşmiyor.";
  }

  if (Object.keys(fieldErrors).length > 0 || !parsed.success) {
    return { fieldErrors };
  }

  const fullName = `${parsed.data.firstName} ${parsed.data.lastName}`;
  const { db } = getLocalDatabase();

  const existingUser = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, parsed.data.email))
    .limit(1);

  if (existingUser.length > 0) {
    return {
      fieldErrors: { email: "Bu e-posta adresi ile zaten bir kayıt bulunmaktadır." },
    };
  }

  try {
    const created = await auth.api.signUpEmail({
      body: {
        name: fullName,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        email: parsed.data.email,
        password: parsed.data.password,
      },
      headers: request.headers,
    });

    if (created?.user?.id) {
      await recordConsent(db, {
        userId: created.user.id,
        consentType: "kvkk_aydinlatma_ack",
        documentVersion: "draft-v1",
        accepted: true,
        request,
      });
      await recordConsent(db, {
        userId: created.user.id,
        consentType: "terms",
        documentVersion: "draft-v1",
        accepted: true,
        request,
      });
      await recordConsent(db, {
        userId: created.user.id,
        consentType: "marketing_explicit_consent",
        documentVersion: "draft-v1",
        accepted: Boolean(parsed.data.marketingConsent),
        request,
      });
      await recordAuditLog(db, {
        actorUserId: created.user.id,
        actorRole: "customer",
        action: "USER_REGISTERED_PENDING_EMAIL",
        targetType: "user",
        targetId: created.user.id,
        request,
      });
    }

    return {
      ok: true,
      registeredEmail: parsed.data.email,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "";
    const statusCode =
      typeof err === "object" && err !== null && "statusCode" in err
        ? Number((err as { statusCode?: number }).statusCode)
        : 0;

    if (statusCode === 422 || message.toLowerCase().includes("already exists") || message.toLowerCase().includes("exist")) {
      return {
        fieldErrors: { email: "Bu e-posta adresi ile zaten bir kayıt bulunmaktadır." },
      };
    }
    if (statusCode === 503 || message.includes("gönderilemedi")) {
      return {
        formError:
          "Doğrulama e-postası gönderilemediği için hesabınız aktif edilmedi. Lütfen daha sonra tekrar deneyin.",
      };
    }
    return {
      formError: "Kayıt işlemi tamamlanamadı. Lütfen bilgilerinizi kontrol edip tekrar deneyin.",
    };
  }
}

export default function KayitPage() {
  const loaderData = useLoaderData<typeof loader>();
  const actionData = useActionData<ActionResult>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [kvkkAck, setKvkkAck] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);

  return (
    <PublicLayout>
      <section className="max-w-lg mx-auto px-4 py-14 space-y-6">
        <div className="space-y-2 text-center">
          <Badge variant="brand">Yeni Üyelik</Badge>
          <h1 className="text-2xl sm:text-3xl font-extrabold">Müşteri Hesabı Oluştur</h1>
          <p className="text-xs text-[var(--color-text-muted)]">
            E-posta doğrulamasından sonra benzersiz müşteri numaranız (M-100001 vb.) otomatik atanır.
          </p>
        </div>

        {actionData?.ok ? (
          <Card className="border-[var(--color-primary)]">
            <CardBody className="space-y-4">
              <Alert variant="success" title={actionData.resent ? "Doğrulama E-postası Tekrar Hazırlandı" : "Kayıt Alındı — E-posta Doğrulaması Bekleniyor"}>
                <strong>{actionData.registeredEmail}</strong> adresine tek kullanımlık doğrulama bağlantısı
                hazırlandı. E-posta adresinizi doğrulamadan hesabınız aktif edilmez ve giriş yapamazsınız.
              </Alert>

              <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                Yerel geliştirme ortamında giden doğrulama e-postaları üretim API&apos;si yerine yalnızca
                sunucu geliştirme günlüğüne ve yerel önizleme kutusuna yönlendirilir.
              </p>

              <Form method="post" className="flex flex-wrap items-center gap-3">
                <input type="hidden" name="intent" value="resend" />
                <input type="hidden" name="email" value={actionData.registeredEmail ?? ""} />
                <Button type="submit" variant="outline" size="sm" loading={isSubmitting}>
                  Doğrulama Bağlantısını Tekrar Gönder
                </Button>
                <Link
                  to="/giris"
                  className="text-xs font-semibold text-[var(--color-primary)] hover:underline"
                >
                  Giriş sayfasına git →
                </Link>
              </Form>
            </CardBody>
          </Card>
        ) : (
          <Card>
            <CardBody>
              {actionData?.formError && (
                <Alert variant="danger" title="Kayıt Hatası" className="mb-4">
                  {actionData.formError}
                </Alert>
              )}

              <Form method="post" noValidate className="space-y-4">
                <input type="hidden" name="intent" value="register" />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    id="reg-first"
                    name="firstName"
                    label="Ad"
                    required
                    autoComplete="given-name"
                    error={actionData?.fieldErrors?.firstName}
                  />
                  <Input
                    id="reg-last"
                    name="lastName"
                    label="Soyad"
                    required
                    autoComplete="family-name"
                    error={actionData?.fieldErrors?.lastName}
                  />
                </div>

                <Input
                  id="reg-email"
                  name="email"
                  type="email"
                  label="E-posta Adresi"
                  required
                  autoComplete="email"
                  error={actionData?.fieldErrors?.email}
                />

                <Input
                  id="reg-pass"
                  name="password"
                  type="password"
                  label="Şifre"
                  required
                  autoComplete="new-password"
                  hint="En az 10 karakter; en az 1 büyük harf, 1 küçük harf ve 1 rakam içermelidir."
                  error={actionData?.fieldErrors?.password}
                />

                <Input
                  id="reg-pass2"
                  name="passwordConfirm"
                  type="password"
                  label="Şifre Tekrarı"
                  required
                  autoComplete="new-password"
                  error={actionData?.fieldErrors?.passwordConfirm}
                />

                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-3 text-xs text-[var(--color-text-muted)]">
                  <strong>KVKK Aydınlatma Bilgilendirmesi (Taslak):</strong> Kişisel verilerinizin
                  işlenmesine ilişkin bilgilendirmeyi{" "}
                  <Link to="/yasal/kvkk-aydinlatma" className="text-[var(--color-primary)] underline">
                    KVKK Aydınlatma Metni
                  </Link>{" "}
                  sayfasından inceleyebilirsiniz. Bilgilendirme onayı ile ticari/pazarlama açık rızası
                  ayrı tutulmaktadır.
                </div>

                <Checkbox
                  id="reg-kvkk"
                  name="kvkkAck"
                  checked={kvkkAck}
                  onChange={(e) => setKvkkAck(e.target.checked)}
                  error={actionData?.fieldErrors?.kvkkAck}
                  label="KVKK Aydınlatma Metni kapsamında bilgilendirildiğimi okudum ve anladım."
                />

                <Checkbox
                  id="reg-terms"
                  name="termsAccepted"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  error={actionData?.fieldErrors?.termsAccepted}
                  label={
                    <span>
                      <Link to="/yasal/hizmet-sartlari" className="text-[var(--color-primary)] underline">
                        Hizmet Şartları (Taslak)
                      </Link>{" "}
                      koşullarını okudum ve kabul ediyorum.
                    </span>
                  }
                />

                <Checkbox
                  id="reg-marketing"
                  name="marketingConsent"
                  checked={marketingConsent}
                  onChange={(e) => setMarketingConsent(e.target.checked)}
                  label="İsteğe bağlı: Kampanya ve hizmet duyuruları için ticari elektronik ileti açık rızası veriyorum (zorunlu değildir)."
                />

                <TurnstileWidget siteKey={loaderData?.turnstileSiteKey} action="register" />

                <Button type="submit" className="w-full" loading={isSubmitting}>
                  Kayıt Ol ve Doğrulama Bağlantısı Gönder
                </Button>
              </Form>

              <p className="text-xs text-center text-[var(--color-text-muted)] mt-4">
                Zaten hesabınız var mı?{" "}
                <Link to="/giris" className="text-[var(--color-primary)] font-medium hover:underline">
                  Giriş Yap
                </Link>
              </p>
            </CardBody>
          </Card>
        )}
      </section>
    </PublicLayout>
  );
}
