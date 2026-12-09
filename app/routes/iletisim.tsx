import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Headphones, Info, MessageSquare } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  Input,
  Select,
  Textarea,
  useToast,
} from "~/components/ui";
import { SITE_CONFIG } from "~/data/siteConfig";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "İletişim",
    description:
      "POK.COM.TR iletişim formu, WhatsApp Business yapılandırma kanalı ve müşteri destek sistemi bağlantısı.",
    path: "/iletisim",
  });
}

export default function IletisimPage() {
  const { pushToast } = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState("web_design");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (name.trim().length < 2) nextErrors.name = "Lütfen adınızı ve soyadınızı girin.";
    if (!email.includes("@")) nextErrors.email = "Geçerli bir e-posta adresi girin.";
    if (message.trim().length < 10) nextErrors.message = "Mesajınız en az 10 karakter olmalıdır.";
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length === 0) {
      pushToast({
        type: "info",
        title: "Form Alanları Doğrulandı (Ön İzleme)",
        description: "Gerçek e-posta gönderimi backend entegrasyonu tamamlandığında aktif edilecektir.",
      });
      setMessage("");
    }
  };

  return (
    <PublicLayout>
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <div className="space-y-3 max-w-3xl">
          <Badge variant="brand">İletişim</Badge>
          <h1 className="text-3xl sm:text-4xl font-extrabold">POK ile İletişime Geçin</h1>
          <p className="text-[var(--color-text-muted)] text-base">
            Web tasarımı, kurulum yapılandırma veya aylık 120 dakika teknik destek sorularınız için
            iletişim kanallarımızı kullanabilirsiniz.
          </p>
        </div>

        <Alert variant="warning" title="Backend Bağlantısı Bilgisi">
          Bu iletişim formu şu anda istemci tarafı doğrulama ile çalışmaktadır; gerçek e-posta gönderimi
          sonraki aşamada (Cloudflare / e-posta servis katmanı bağlandığında) aktif edilecektir.
        </Alert>

        <div className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Form */}
          <Card className="lg:col-span-7">
            <CardBody>
              <h2 className="text-lg font-bold mb-4">İletişim Formu</h2>
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <Input
                    id="contact-name"
                    label="Ad Soyad"
                    required
                    placeholder="Adınız Soyadınız"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    error={errors.name}
                  />
                  <Input
                    id="contact-email"
                    type="email"
                    label="E-posta"
                    required
                    placeholder="ornek@eposta.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    error={errors.email}
                  />
                </div>

                <Select
                  id="contact-topic"
                  label="Konu"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  options={[
                    { value: "web_design", label: "Web Sitesi Tasarımı" },
                    { value: "setup", label: "Kurulum ve Yapılandırma" },
                    { value: "support", label: "Aylık 120 Dk Teknik Destek" },
                    { value: "other", label: "Diğer" },
                  ]}
                />

                <Textarea
                  id="contact-message"
                  label="Mesajınız"
                  required
                  placeholder="İhtiyacınızı veya sorunuzu kısaca açıklayın..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  error={errors.message}
                />

                <Button type="submit">Formu Doğrula (Önizleme)</Button>
              </form>
            </CardBody>
          </Card>

          {/* Sağ Bilgi Kartları */}
          <div className="lg:col-span-5 space-y-4">
            <Card>
              <CardBody className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
                  <h2 className="text-base font-bold">Kurumsal WhatsApp Business</h2>
                </div>
                {SITE_CONFIG.contact.whatsappBusinessUrl ? (
                  <a
                    href={SITE_CONFIG.contact.whatsappBusinessUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center px-4 py-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-xs font-semibold"
                  >
                    WhatsApp ile Yaz
                  </a>
                ) : (
                  <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                    {SITE_CONFIG.contact.phoneNote} (Yönetici ayarlarından bağlandığında aktif düğme
                    görünecektir.)
                  </p>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardBody className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <Headphones className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
                  <h2 className="text-base font-bold">Müşteri Destek Sistemi</h2>
                </div>
                <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                  Mevcut müşterilerimiz destek talebi oluşturabilir ve AnyDesk randevusu planlayabilir.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link
                    to={SITE_CONFIG.contact.supportPortalPath}
                    className="inline-flex items-center px-3.5 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-xs font-semibold text-[var(--color-primary)] hover:border-[var(--color-primary)]"
                  >
                    Destek Paneline Git (Demo)
                  </Link>
                  <Link
                    to="/hizmetler/teknik-destek"
                    className="inline-flex items-center px-3.5 py-2 rounded-lg border border-[var(--color-border)] text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
                  >
                    Destek Kapsamı
                  </Link>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardBody className="space-y-2">
                <div className="flex items-center gap-2">
                  <Info className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
                  <h2 className="text-base font-bold">Genel İletişim ve Künye Bilgileri</h2>
                </div>
                <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                  <strong>Alan Adı:</strong> {SITE_CONFIG.domain}
                </p>
                <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                  <strong>Saat Dilimi:</strong> {SITE_CONFIG.timezone}
                </p>
                <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                  {SITE_CONFIG.contact.companyTitleNote}
                </p>
                <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                  {SITE_CONFIG.contact.addressNote}
                </p>
              </CardBody>
            </Card>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
