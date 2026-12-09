import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  type ActionFunctionArgs,
} from "react-router";
import { Headphones, Info, MessageSquare } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, Input, Select, Textarea, TurnstileWidget } from "~/components/ui";
import { TICKET_CATEGORY_LABELS } from "~/lib/domainLabels";
import { buildPageMeta } from "~/lib/seo";
import { getLocalDatabase } from "~/server/db/client";
import { buildOfficialWhatsappUrl, getSystemSettings } from "~/server/repositories/settingsRepository";
import { createPublicInquiry } from "~/server/repositories/supportRepository";
import {
  assertSameOrigin,
  getClientIp,
} from "~/server/services/security";
import { getRateLimiter, getTurnstileSiteKey, getTurnstileVerifier } from "~/server/services/securityPorts";

export function meta() {
  return buildPageMeta({
    title: "İletişim ve Ücretsiz Ön Destek",
    description:
      "POK.COM.TR ücretsiz ve giriş gerektirmeyen destek formu, isteğe bağlı WhatsApp Business kanalı ve müşteri destek sistemi.",
    path: "/iletisim",
  });
}

export async function loader() {
  const { db } = getLocalDatabase();
  const settings = await getSystemSettings(db);
  const whatsappUrl = buildOfficialWhatsappUrl(
    settings.whatsappBusinessNumber,
    "Merhaba, POK.COM.TR destek/hizmetler hakkında bilgi almak istiyorum.",
  );
  return {
    whatsappUrl,
    contactEmail: settings.contactEmail || null,
    turnstileSiteKey: getTurnstileSiteKey(),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }

  const formData = await request.formData();
  const ip = getClientIp(request);

  const rate = await getRateLimiter().consume(`public-inquiry:${ip}`, 10, 60_000);
  if (!rate.allowed) {
    return {
      error: `Çok fazla talep gönderildi. Lütfen ${rate.retryAfterSeconds} saniye sonra tekrar deneyin.`,
    };
  }

  const turnstile = await getTurnstileVerifier().verify(
    formData.get("cf-turnstile-response")?.toString(),
    ip,
    { expectedAction: "public_inquiry", request },
  );
  if (!turnstile.success) {
    return { error: "Bot doğrulaması başarısız oldu." };
  }

  const fullName = String(formData.get("fullName") || "");
  const email = String(formData.get("email") || "");
  const subject = String(formData.get("subject") || "");
  const category = String(formData.get("category") || "general_inquiry");
  const message = String(formData.get("message") || "");

  const { adapter, db } = getLocalDatabase();
  try {
    const created = await createPublicInquiry(db, adapter, {
      fullName,
      email,
      subject,
      category,
      message,
      source: "public_form",
      request,
    });
    return {
      okInquiry: {
        inquiryCode: created.inquiryCode,
        trackingToken: created.trackingToken,
      },
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Destek talebi gönderilemedi." };
  }
}

export default function IletisimPage() {
  const { whatsappUrl, contactEmail, turnstileSiteKey } = useLoaderData<typeof loader>();
  const actionData = useActionData<{
    error?: string;
    okInquiry?: { inquiryCode: string; trackingToken: string };
  }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  return (
    <PublicLayout>
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <div className="space-y-3 max-w-3xl">
          <Badge variant="brand">Ücretsiz İletişim ve Ön Destek</Badge>
          <h1 className="text-3xl sm:text-4xl font-extrabold">POK ile İletişime Geçin</h1>
          <p className="text-[var(--color-text-muted)] text-base">
            Üyelik veya WhatsApp hesabı açmanız gerekmeden aşağıdaki form üzerinden ücretsiz bilgi ve
            ön destek talebi gönderebilirsiniz.
          </p>
        </div>

        {actionData?.error && (
          <Alert variant="danger" title="Talep Gönderilemedi">
            {actionData.error}
          </Alert>
        )}

        {actionData?.okInquiry && (
          <Alert variant="success" title={`Talebiniz Kaydedildi: ${actionData.okInquiry.inquiryCode}`}>
            <p className="mb-2">
              Ön destek kaydınız veritabanına alındı. Üyelik gerekmeden aşağıdaki güvenli takip
              bağlantısıyla ekibimizin yanıtını görüntüleyebilirsiniz (lütfen bu bağlantıyı saklayın):
            </p>
            <Link
              to={`/destek-takip?kod=${encodeURIComponent(actionData.okInquiry.inquiryCode)}&token=${encodeURIComponent(actionData.okInquiry.trackingToken)}`}
              className="inline-flex items-center px-3 py-1.5 rounded bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-mono text-xs font-bold"
            >
              Talebi Takip Et ({actionData.okInquiry.inquiryCode}) →
            </Link>
          </Alert>
        )}

        <div className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Ücretsiz Misafir Destek / İletişim Formu */}
          <Card className="lg:col-span-7">
            <CardBody>
              <h2 className="text-lg font-bold mb-1">Ücretsiz Destek &amp; Bilgi Formu</h2>
              <p className="text-xs text-[var(--color-text-muted)] mb-4">
                Bu form üzerinden iletilen sorular misafir talebi olarak kaydedilir; özel müşteri
                paneli verileri veya destek dakikası gerektirmez.
              </p>
              <Form method="post" className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <Input
                    id="contact-name"
                    name="fullName"
                    label="Ad Soyad"
                    required
                    placeholder="Adınız Soyadınız"
                  />
                  <Input
                    id="contact-email"
                    name="email"
                    type="email"
                    label="E-posta"
                    required
                    placeholder="ornek@eposta.com"
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <Input
                    id="contact-subject"
                    name="subject"
                    label="Konu"
                    required
                    placeholder="Kısa talep başlığı"
                  />
                  <Select
                    id="contact-category"
                    name="category"
                    label="Kategori"
                    options={Object.entries(TICKET_CATEGORY_LABELS).map(([value, label]) => ({
                      value,
                      label,
                    }))}
                  />
                </div>

                <Textarea
                  id="contact-message"
                  name="message"
                  label="Mesajınız"
                  required
                  rows={5}
                  placeholder="İhtiyacınızı veya sorunuzu kısaca açıklayın (en az 10 karakter)..."
                />

                <TurnstileWidget siteKey={turnstileSiteKey} action="public_inquiry" />

                <div className="flex flex-wrap items-center gap-3">
                  <Button type="submit" loading={isSubmitting}>
                    Ücretsiz Destek Talebi Gönder
                  </Button>
                  <Link
                    to="/destek-takip"
                    className="text-xs text-[var(--color-primary)] hover:underline"
                  >
                    Mevcut Misafir Talebini Sorgula →
                  </Link>
                </div>
              </Form>
            </CardBody>
          </Card>

          {/* Sağ Bilgi Kartları */}
          <div className="lg:col-span-5 space-y-4">
            <Card>
              <CardBody className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
                  <h2 className="text-base font-bold">İsteğe Bağlı WhatsApp Business</h2>
                </div>
                {whatsappUrl ? (
                  <div className="space-y-2">
                    <p className="text-xs text-[var(--color-text-muted)]">
                      İsterseniz doğrudan WhatsApp üzerinden yazabilirsiniz; mesajlarınız destek
                      ekibimiz tarafından manuel olarak incelenir (zorunlu değildir).
                    </p>
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center px-4 py-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-xs font-semibold"
                    >
                      WhatsApp ile Yaz (wa.me)
                    </a>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                    WhatsApp Business iletişim numarası yönetici panelinden henüz
                    yapılandırılmamıştır. Sahte numara gösterilmez; form üzerinden ücretsiz destek
                    talebi gönderebilirsiniz.
                  </p>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardBody className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <Headphones className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
                  <h2 className="text-base font-bold">Kayıtlı Müşteri Destek Paneli</h2>
                </div>
                <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                  Mevcut müşterilerimiz panellerinden destek talebi açabilir, AnyDesk randevusu
                  alabilir ve kalan destek dakikalarını görebilir.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link
                    to="/giris"
                    className="inline-flex items-center px-4 py-2 rounded-lg border border-[var(--color-border)] hover:border-[var(--color-primary)] text-xs font-semibold"
                  >
                    Müşteri Girişi
                  </Link>
                  <Link
                    to="/panel/destek"
                    className="inline-flex items-center px-4 py-2 rounded-lg border border-[var(--color-border)] hover:border-[var(--color-primary)] text-xs font-semibold"
                  >
                    Destek Panelim
                  </Link>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardBody className="space-y-2">
                <div className="flex items-center gap-2">
                  <Info className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
                  <h2 className="text-base font-bold">İletişim Bilgileri</h2>
                </div>
                <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                  E-posta: {contactEmail ?? "Yönetici ayarlarından yapılandırılacak"}
                </p>
                <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                  Çalışma Saatleri (Europe/Istanbul): Çarşamba, Perşembe, Cuma 21:00–22:00 · Diğer
                  günler kesinleşme sürecindedir.
                </p>
              </CardBody>
            </Card>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
