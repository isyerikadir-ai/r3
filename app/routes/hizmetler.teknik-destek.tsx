import { Link } from "react-router";
import { CheckCircle2, ShieldAlert } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Card, CardBody } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Uzaktan Teknik Destek",
    description:
      "Aylık 120 dakika (2 saat) Windows, macOS ve Linux uzaktan teknik destek. AnyDesk ile müşteri onaylı bağlantı.",
    path: "/hizmetler/teknik-destek",
  });
}

const INCLUDED = [
  "Windows, macOS ve Linux işletim sistemi teknik desteği",
  "AnyDesk ile müşteri onaylı uzaktan bağlantı",
  "Program kurulumu, güncelleme ve yapılandırma",
  "İnternet, bağlantı, DNS, hosting ve web sitesi sorun giderme",
  "E-posta (IMAP, POP3, SMTP) telefon ve bilgisayar kurulumları",
  "Küçük teknik düzenlemeler ve temel web sitesi bakımı",
];

const EXCLUDED = [
  "Donanım tamiri ve fiziksel parça değişimi",
  "Profesyonel veri kurtarma işlemleri",
  "Büyük ölçekli kurumsal sunucu / veri merkezi yönetimi",
];

export default function TeknikDestekPage() {
  return (
    <PublicLayout>
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
        <div className="space-y-3">
          <Badge variant="brand">Aylık 120 Dakika Destek Paketi</Badge>
          <h1 className="text-3xl sm:text-4xl font-bold">AnyDesk ile Randevulu Uzaktan Teknik Destek</h1>
          <p className="text-[var(--color-text-muted)]">
            Ana destek paketi aylık 120 dakika (2 saat) içerir. Aktif teknik çözüm sırasında sayaç çalışır;
            bilgilendirme ve randevu planlaması süreden düşülmez.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <Card>
            <CardBody className="space-y-3">
              <h2 className="text-base font-bold text-[var(--color-primary)]">Destek Kapsamı</h2>
              <ul className="space-y-2.5 text-sm">
                {INCLUDED.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-3">
              <h2 className="text-base font-bold text-[#F87171]">Kapsam Dışı İşlemler</h2>
              <ul className="space-y-2.5 text-sm text-[var(--color-text-muted)]">
                {EXCLUDED.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        </div>

        <Alert variant="info" title="Uzaktan Bağlantı Prosedürü">
          Uzaktan bağlantı yalnızca AnyDesk üzerinden ve sizin açık onayınızla başlatılır. İhtiyaç hâlinde
          ek 30 dakika veya 60 dakika destek paketleri satın alınabilir.
        </Alert>

        <Link
          to="/paketler"
          className="inline-flex px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)]"
        >
          Destek Paketini Görüntüle
        </Link>
      </section>
    </PublicLayout>
  );
}
