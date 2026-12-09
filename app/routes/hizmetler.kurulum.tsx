import { Link } from "react-router";
import { CheckCircle2 } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Card, CardBody } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Kurulum ve Yapılandırma Desteği",
    description:
      "Alan adı ve hosting satın alma rehberliği, DNS/SSL kurulumu ve Outlook, Thunderbird, Android, iPhone, Windows, macOS, Linux e-posta yapılandırması.",
    path: "/hizmetler/kurulum-destegi",
  });
}

const ITEMS = [
  "Alan adı ve hosting satın alma konusunda tarafsız rehberlik",
  "DNS kayıtları ve nameserver yapılandırması",
  "Alan adı ile hosting bağlantısı ve SSL kurulumu / kontrolü",
  "Kurumsal e-posta kurulumu (IMAP, POP3, SMTP)",
  "Outlook, Thunderbird, Android ve iPhone e-posta yapılandırması",
  "Windows, macOS ve Linux cihazlarda istemci kurulumu",
];

export default function KurulumDestegiPage() {
  return (
    <PublicLayout>
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
        <div className="space-y-3">
          <Badge variant="brand">Kurulum &amp; Yapılandırma</Badge>
          <h1 className="text-3xl sm:text-4xl font-bold">Domain, Hosting, DNS, SSL ve E-posta Kurulumu</h1>
          <p className="text-[var(--color-text-muted)]">
            Altyapı hesaplarınız kendi adınıza kalırken teknik kurulum adımlarını eksiksiz tamamlıyoruz.
          </p>
        </div>

        <Card>
          <CardBody className="grid sm:grid-cols-2 gap-4">
            {ITEMS.map((item) => (
              <div key={item} className="flex items-start gap-2.5 text-sm">
                <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" />
                <span>{item}</span>
              </div>
            ))}
          </CardBody>
        </Card>

        <Alert variant="info" title="Güvenlik İlkesi">
          Hosting, alan adı ve e-posta parolalarınız veritabanında açık metin olarak tutulmaz; mümkün
          olduğunda geçici/sınırlı yetki veya kendi ekranınızda onaylı işlem yöntemi uygulanır.
        </Alert>

        <Link
          to="/paketler"
          className="inline-flex px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)]"
        >
          Kurulum Paketini İncele
        </Link>
      </section>
    </PublicLayout>
  );
}
