import { Link } from "react-router";
import { ArrowRight, CheckCircle2, Mail, Server } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { JsonLd } from "~/components/public/PublicBlocks";
import { Alert, Badge, Card, CardBody } from "~/components/ui";
import { buildPageMeta, buildServiceJsonLd } from "~/lib/seo";

const PATH = "/hizmetler/kurulum-destegi";
const DESC =
  "Alan adı ve hosting satın alma rehberliği, DNS/nameserver/SSL kurulumu, IMAP/POP3/SMTP ve Outlook, Thunderbird, Android, iPhone, Windows, macOS, Linux e-posta kurulumu.";

export function meta() {
  return buildPageMeta({
    title: "Kurulum ve Yapılandırma Desteği",
    description: DESC,
    path: PATH,
  });
}

const DOMAIN_HOSTING_ITEMS = [
  "Alan adı (domain) satın alma sürecinde doğru uzantı ve kayıt rehberliği",
  "Web projenizin ihtiyacına uygun hosting paketi seçimi ve satın alma rehberliği",
  "DNS kayıtları (A, CNAME, MX, TXT/SPF) ve nameserver yapılandırması",
  "Alan adı ile hosting hesabının birbirine bağlanması",
  "SSL sertifikası kurulumu, HTTPS yönlendirmesi ve tarayıcı doğrulama kontrolü",
];

const EMAIL_CLIENT_ITEMS = [
  "Kurumsal e-posta hesaplarının (adiniz@alanadiniz.com) oluşturulması ve yapılandırması",
  "IMAP, POP3 ve SMTP gelen/giden sunucu ve port ayarlarının yapılandırılması",
  "Microsoft Outlook kurumsal e-posta kurulumu",
  "Mozilla Thunderbird e-posta istemcisi kurulumu",
  "Android ve iPhone (iOS Mail / uyumlu istemci) mobil e-posta kurulumu",
  "Windows, macOS ve Linux masaüstü sistemlerde e-posta yapılandırması",
];

export default function KurulumDestegiPage() {
  return (
    <PublicLayout>
      <JsonLd
        data={buildServiceJsonLd({
          name: "Kurulum ve Yapılandırma Desteği",
          description: DESC,
          path: PATH,
          serviceType: "IT Setup and Email Configuration",
        })}
      />

      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <div className="space-y-4 max-w-3xl">
          <Badge variant="brand">Kurulum ve Yapılandırma Desteği</Badge>
          <h1 className="text-3xl sm:text-4xl font-extrabold leading-tight">
            Alan adı, hosting, SSL ve{" "}
            <span className="text-[var(--color-primary)]">tüm cihazlarda e-posta kurulumu</span>
          </h1>
          <p className="text-base text-[var(--color-text-muted)] leading-relaxed">
            Teknik ayarlarla vakit kaybetmeyin. Satın almadan DNS yönlendirmeye, SSL kurulumundan mobil ve
            masaüstü e-posta istemcilerine kadar tüm yapılandırmayı sizin adınıza eksiksiz tamamlıyoruz.
          </p>
        </div>

        <Alert variant="warning" title="Önemli İş Modeli Açıklaması — Mülkiyet ve Ödemeler">
          POK müşteriye alan adı, hosting veya kurumsal e-posta <strong>satmaz</strong>. Bu hizmetleri
          doğrudan sağlayıcınızdan kendi adınıza satın alır ve bedellerini sağlayıcınıza ödersiniz. POK
          yalnızca doğru hizmeti seçmenizde rehberlik ve teknik kurulum/yapılandırma desteği sunar.
        </Alert>

        <div className="grid md:grid-cols-2 gap-6">
          <Card>
            <CardBody className="space-y-4">
              <div className="flex items-center gap-2.5">
                <Server className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
                <h2 className="text-lg font-bold">Alan Adı, Hosting, DNS ve SSL</h2>
              </div>
              <ul className="space-y-2.5 text-sm">
                {DOMAIN_HOSTING_ITEMS.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-4">
              <div className="flex items-center gap-2.5">
                <Mail className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
                <h2 className="text-lg font-bold">Kurumsal E-posta ve İstemci Kurulumları</h2>
              </div>
              <ul className="space-y-2.5 text-sm">
                {EMAIL_CLIENT_ITEMS.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        </div>

        <Alert variant="info" title="Parola Güvenliği Politikamız">
          Müşterinin hosting, alan adı ve e-posta parolaları açık metin olarak veritabanında tutulmaz.
          Kurulum sırasında geçici erişim, sınırlı alt yetki veya kendi ekranınızda işlem yöntemi
          kullanılır.
        </Alert>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/paketler"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)]"
          >
            <span>Kurulum Paketini İncele</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Link
            to="/iletisim"
            className="inline-flex items-center px-5 py-2.5 rounded-lg border border-[var(--color-border)] text-sm font-medium hover:border-[var(--color-primary)]"
          >
            Soru Sor / Bilgi Al
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
