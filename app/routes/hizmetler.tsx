import { Link } from "react-router";
import { ArrowRight, Globe, Headphones, Wrench } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { Badge, Card, CardBody } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Hizmetler",
    description:
      "POK.COM.TR hizmetleri: özel web sitesi tasarımı, domain/hosting/e-posta kurulum desteği ve aylık 120 dakika AnyDesk uzaktan destek.",
    path: "/hizmetler",
  });
}

const SERVICES = [
  {
    title: "Web Sitesi Tasarımı",
    to: "/hizmetler/web-sitesi-tasarimi",
    icon: Globe,
    desc: "Kişiye ve kuruma özel HTML, CSS, JS ve ihtiyaca göre PHP geliştirme; mobil uyumluluk, temel SEO ve mevcut hostinginize yayınlama.",
  },
  {
    title: "Kurulum ve Yapılandırma Desteği",
    to: "/hizmetler/kurulum-destegi",
    icon: Wrench,
    desc: "Alan adı ve hosting rehberliği, DNS/nameserver, SSL ve Outlook/Thunderbird/mobil/masaüstü e-posta (IMAP, POP3, SMTP) kurulumu.",
  },
  {
    title: "Uzaktan Teknik Destek (Aylık 120 Dk)",
    to: "/hizmetler/teknik-destek",
    icon: Headphones,
    desc: "Windows, macOS ve Linux sistemlerde AnyDesk ile onaylı uzaktan bağlantı, program/internet/e-posta/web sorun giderme.",
  },
];

export default function HizmetlerPage() {
  return (
    <PublicLayout>
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
        <div className="space-y-3">
          <Badge variant="brand">Hizmetler</Badge>
          <h1 className="text-3xl sm:text-4xl font-bold">İhtiyacınıza göre modüler bilişim çözümleri</h1>
          <p className="text-[var(--color-text-muted)] max-w-2xl">
            Her hizmet bağımsız satın alınabilir veya birlikte planlanabilir. Altyapı hesapları daima
            sizin adınıza kalır.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {SERVICES.map((srv) => {
            const Icon = srv.icon;
            return (
              <Card key={srv.to}>
                <CardBody className="space-y-4">
                  <Icon className="w-6 h-6 text-[var(--color-primary)]" />
                  <h2 className="text-lg font-bold">{srv.title}</h2>
                  <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">{srv.desc}</p>
                  <Link
                    to={srv.to}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline"
                  >
                    <span>Hizmet detayına git</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </CardBody>
              </Card>
            );
          })}
        </div>
      </section>
    </PublicLayout>
  );
}
