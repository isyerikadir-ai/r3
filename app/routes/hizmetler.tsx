import { Link } from "react-router";
import { ArrowRight, CheckCircle2, Globe, Headphones, Wrench } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Card, CardBody } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Hizmetler",
    description:
      "POK.COM.TR hizmetleri: kişiye özel web sitesi tasarımı, domain/hosting/e-posta kurulum desteği ve aylık 120 dakika AnyDesk uzaktan teknik destek.",
    path: "/hizmetler",
  });
}

const SERVICES = [
  {
    title: "Web Sitesi Tasarımı",
    to: "/hizmetler/web-sitesi-tasarimi",
    icon: Globe,
    badge: "Özel Geliştirme",
    desc: "Kurumsal, kişisel tanıtım, portföy ve blog siteleri. HTML, CSS, JavaScript ve ihtiyaca göre uyumlu teknolojilerle geliştirme, temel SEO, revizyon ve kendi hostinginize yayına alma.",
    highlights: [
      "Mobil uyumlu özel tasarım",
      "Temel SEO ve iletişim formları",
      "Mevcut hostinginize yükleme ve SSL",
    ],
  },
  {
    title: "Kurulum ve Yapılandırma Desteği",
    to: "/hizmetler/kurulum-destegi",
    icon: Wrench,
    badge: "Altyapı & E-posta",
    desc: "Alan adı ve hosting satın alma rehberliği, DNS/nameserver, SSL ve Outlook, Thunderbird, Android, iPhone, Windows, macOS, Linux e-posta kurulumları.",
    highlights: [
      "Alan adı ve hosting mülkiyeti sizde kalır",
      "IMAP, POP3 ve SMTP e-posta kurulumu",
      "DNS, nameserver ve SSL doğrulaması",
    ],
  },
  {
    title: "Uzaktan Teknik Destek (Aylık 120 Dk)",
    to: "/hizmetler/teknik-destek",
    icon: Headphones,
    badge: "AnyDesk · Randevulu",
    desc: "Aylık 120 dakika aktif uzaktan teknik destek. Windows, macOS ve Linux sistemlerde yazılım, bağlantı, e-posta ve web sitesi sorunlarının giderilmesi.",
    highlights: [
      "Aylık 120 dk (sınırsız değildir)",
      "Panel ve WhatsApp Business talebi",
      "Ek 30 / 60 dk destek paketleri",
    ],
  },
];

export default function HizmetlerPage() {
  return (
    <PublicLayout>
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <div className="space-y-3 max-w-3xl">
          <Badge variant="brand">Hizmet Kataloğu</Badge>
          <h1 className="text-3xl sm:text-4xl font-extrabold">
            Her biri net tanımlanmış üç temel bilişim hizmeti
          </h1>
          <p className="text-[var(--color-text-muted)] text-base leading-relaxed">
            Hangi hizmeti aldığınızı baştan bilmeniz için kapsamları ve kapsam dışı işlemleri ayrı ayrı
            tanımlıyoruz. Tüm altyapı hesapları müşterinin kendi adına kalır.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {SERVICES.map((srv) => {
            const Icon = srv.icon;
            return (
              <Card key={srv.to} className="flex flex-col justify-between hover:border-[var(--color-primary)] transition-colors">
                <CardBody className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="w-11 h-11 rounded-lg bg-[var(--color-surface-elevated)] border border-[var(--color-border)] flex items-center justify-center">
                      <Icon className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
                    </div>
                    <Badge variant="neutral">{srv.badge}</Badge>
                  </div>
                  <h2 className="text-xl font-bold">{srv.title}</h2>
                  <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">{srv.desc}</p>
                  <ul className="space-y-2 pt-2 border-t border-[var(--color-border)] text-xs">
                    {srv.highlights.map((h) => (
                      <li key={h} className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-primary)] shrink-0" aria-hidden="true" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </CardBody>
                <div className="p-5 pt-0">
                  <Link
                    to={srv.to}
                    className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-lg bg-[var(--color-surface-elevated)] border border-[var(--color-border)] hover:border-[var(--color-primary)] text-xs font-semibold text-[var(--color-primary)] transition-colors"
                  >
                    <span>Hizmet Sayfasını İncele</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>

        <Alert variant="info" title="Hosting ve Alan Adı Satışı Yapılmaz">
          POK bir hosting şirketi veya domain bayisi değildir. Kendi adınıza aldığınız hizmetlerin
          tasarımını, kurulumunu ve teknik desteğini üstleniriz.
        </Alert>
      </section>
    </PublicLayout>
  );
}
