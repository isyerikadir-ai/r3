import { Link } from "react-router";
import { CheckCircle2 } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { Badge, Card, CardBody } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Web Sitesi Tasarımı",
    description:
      "Kurumsal, kişisel tanıtım, portföy ve blog siteleri; HTML/CSS/JS/PHP geliştirme, SEO, SSL ve mevcut hostinginize yayına alma.",
    path: "/hizmetler/web-sitesi-tasarimi",
  });
}

const ITEMS = [
  "Kişiye özel kurumsal, kişisel tanıtım, portföy veya blog web sitesi tasarımı",
  "HTML, CSS, JavaScript ve ihtiyaca göre PHP veya uyumlu teknolojilerle geliştirme",
  "Mobil uyumlu (responsive) tasarım ve temel SEO yapılandırması",
  "İletişim formları, menü ve sayfa düzenlemeleri",
  "Müşterinin mevcut hosting hesabına yükleme, alan adı bağlantısı ve SSL yapılandırması",
  "15 alanlı tasarım briefi ve aşamalı revizyon/teslimat takibi",
];

export default function WebTasarimPage() {
  return (
    <PublicLayout>
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
        <div className="space-y-3">
          <Badge variant="brand">Web Tasarım Hizmeti</Badge>
          <h1 className="text-3xl sm:text-4xl font-bold">Kişiye ve kuruma özel modern web sitesi tasarımı</h1>
          <p className="text-[var(--color-text-muted)]">
            Siteniz kendi hosting ve alan adınız üzerinde çalışır. Tasarım, kodlama ve yayınlama sürecini
            müşteri panelinden adım adım takip edersiniz.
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

        <div className="flex flex-wrap gap-3">
          <Link
            to="/paketler"
            className="px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)]"
          >
            Paketleri Gör
          </Link>
          <Link
            to="/panel/projeler/yeni-talep"
            className="px-5 py-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm font-medium hover:border-[var(--color-primary)]"
          >
            Tasarım Brief Formunu İncele (Demo)
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
