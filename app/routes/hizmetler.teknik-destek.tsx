import { Link } from "react-router";
import { ArrowRight, Calendar, CheckCircle2, Headphones, MessageSquare, ShieldAlert } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { JsonLd } from "~/components/public/PublicBlocks";
import { Alert, Badge, Card, CardBody } from "~/components/ui";
import { buildPageMeta, buildServiceJsonLd } from "~/lib/seo";

const PATH = "/hizmetler/teknik-destek";
const DESC =
  "Aylık 120 dakika uzaktan teknik destek: AnyDesk ile Windows, macOS ve Linux desteği, telefon ve bilgisayar e-posta kurulumu, randevu ve WhatsApp/panel talepleri.";

export function meta() {
  return buildPageMeta({
    title: "Uzaktan Teknik Destek (Aylık 120 Dakika)",
    description: DESC,
    path: PATH,
  });
}

const SUPPORT_SCOPE = [
  "Aylık 120 dakika (2 saat) aktif uzaktan teknik destek hakkı",
  "Windows, macOS ve Linux masaüstü işletim sistemlerinde teknik destek",
  "AnyDesk ile müşterinin açık iznine dayalı uzaktan bağlantı",
  "Telefon (Android / iPhone) ve bilgisayarlarda kurumsal e-posta (IMAP/POP3/SMTP) kurulumu",
  "Program kurulumu, güncelleme ve yazılım sorunlarının giderilmesi",
  "İnternet/bağlantı sorunları, DNS/hosting yapılandırma yardımı ve temel web bakımı",
];

const CHANNELS_AND_RULES = [
  {
    icon: Headphones,
    title: "Müşteri Paneli Talepleri",
    desc: "Panel üzerinden kategori seçerek ve ekran görüntüsü ekleyerek T-2026-xxxxxx numaralı talep oluşturursunuz.",
  },
  {
    icon: MessageSquare,
    title: "WhatsApp Business Desteği",
    desc: "WhatsApp Business üzerinden iletilen talepler de aynı destek sisteminde birleştirilir; aktif teknik çözüm süresi hakka yansıtılır.",
  },
  {
    icon: Calendar,
    title: "Randevu Sistemi (TSİ)",
    desc: "Çalışma takvimine göre kalan sürenize uygun 30 veya 60 dakikalık slot seçerek çakışmasız randevu alırsınız.",
  },
];

export default function TeknikDestekPage() {
  return (
    <PublicLayout>
      <JsonLd
        data={buildServiceJsonLd({
          name: "Aylık 120 Dakika Uzaktan Teknik Destek",
          description: DESC,
          path: PATH,
          serviceType: "Remote Technical Support",
        })}
      />

      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <div className="space-y-4 max-w-3xl">
          <Badge variant="brand">Aylık 120 Dakika · AnyDesk</Badge>
          <h1 className="text-3xl sm:text-4xl font-extrabold leading-tight">
            Ölçülebilir, randevulu ve{" "}
            <span className="text-[var(--color-primary)]">aylık 120 dakikalık</span> uzaktan teknik destek
          </h1>
          <p className="text-base text-[var(--color-text-muted)] leading-relaxed">
            Ana destek paketi aylık <strong>120 dakika (2 saat)</strong> aktif teknik çözüm süresi içerir.
            Sınırsız teknik destek sunulmaz; yalnızca aktif teknik çalışma süresi sayaçtan düşülür ve
            ihtiyaç duyduğunuzda ek süre paketleri ayrıca satın alınabilir.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {CHANNELS_AND_RULES.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.title}>
                <CardBody className="space-y-3">
                  <Icon className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
                  <h2 className="text-base font-bold">{item.title}</h2>
                  <p className="text-xs sm:text-sm text-[var(--color-text-muted)] leading-relaxed">
                    {item.desc}
                  </p>
                </CardBody>
              </Card>
            );
          })}
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <Card>
            <CardBody className="space-y-4">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">Destek Kapsamı</h2>
              <ul className="space-y-2.5 text-sm">
                {SUPPORT_SCOPE.map((item) => (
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
              <h2 className="text-lg font-bold text-[#F87171]">Sınırlar ve Kapsam Dışı İşlemler</h2>
              <ul className="space-y-2.5 text-sm text-[var(--color-text-muted)]">
                <li className="flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Aylık hak 120 dakika ile sınırlıdır; sınırsız destek değildir.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>120 dakika aşımında Ek 30 dk / Ek 60 dk hizmetleri ayrıca ücretlendirilir.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Donanım tamiri, fiziksel parça değişimi ve profesyonel veri kurtarma kapsam dışıdır.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Büyük ölçekli sunucu yönetimi ayrı kapsam olarak değerlendirilir.</span>
                </li>
              </ul>
            </CardBody>
          </Card>
        </div>

        <Alert variant="info" title="AnyDesk Bağlantı Güvenliği">
          Uzaktan bağlantı aracı olarak yalnızca AnyDesk kullanılır. Müşterinin açık izni olmadan bağlantı
          başlatılmaz; şifre ve hesap bilgileri kaydedilmez.
        </Alert>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/paketler"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)]"
          >
            <span>Destek &amp; Ek Süre Paketlerini Gör</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Link
            to="/sikca-sorulan-sorular"
            className="inline-flex items-center px-5 py-2.5 rounded-lg border border-[var(--color-border)] text-sm font-medium hover:border-[var(--color-primary)]"
          >
            Sık Sorulan Sorular
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
