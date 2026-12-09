import { Link } from "react-router";
import {
  ArrowRight,
  CheckCircle2,
  Globe,
  Headphones,
  Layers,
  MonitorSmartphone,
  ShieldCheck,
  Terminal,
  Wrench,
} from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { ConceptPreviewGraphic, FaqAccordion, JsonLd } from "~/components/public/PublicBlocks";
import { Badge, Card, CardBody } from "~/components/ui";
import { MOCK_FAQS, MOCK_PACKAGES, MOCK_PORTFOLIO } from "~/data/mock/pokData";
import { formatCurrencyTry } from "~/lib/format";
import { buildOrganizationJsonLd, buildPageMeta, buildWebSiteJsonLd } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "POK | İşinizi Dijital Dünyaya Taşıyoruz",
    description:
      "Kişiye özel web sitesi tasarımı, alan adı/hosting/e-posta kurulum desteği ve aylık 120 dakika AnyDesk uzaktan teknik destek hizmetleri.",
    path: "/",
  });
}

const WHY_POK = [
  {
    icon: Layers,
    title: "Müşteriye özel çalışma",
    desc: "Hazır kalıplar yerine sektörünüze, hedef kitlenize ve ihtiyaçlarınıza göre tasarlanmış web çözümleri.",
  },
  {
    icon: Headphones,
    title: "Uzaktan destek",
    desc: "Müşteri onaylı AnyDesk bağlantısı ve randevu takvimi ile hızlı ve kayıtlı teknik müdahale.",
  },
  {
    icon: Terminal,
    title: "Farklı işletim sistemleriyle çalışma",
    desc: "Windows, macOS ve Linux bilgisayarlarda, Android ve iPhone cihazlarda kurulum ve teknik destek.",
  },
  {
    icon: Wrench,
    title: "Kurulum ve yapılandırma desteği",
    desc: "Alan adı, hosting, DNS, SSL ve kurumsal e-posta (IMAP/POP3/SMTP) ayarlarının eksiksiz yapılması.",
  },
  {
    icon: MonitorSmartphone,
    title: "Tek müşteri panelinden hizmet takibi",
    desc: "Siparişler, tasarım briefi, revizyonlar, destek talepleri, randevular ve kalan 120 dk hak tek yerde.",
  },
  {
    icon: ShieldCheck,
    title: "Açık ve anlaşılır hizmet kapsamı",
    desc: "Altyapı hesapları müşterinin kendi adına kalır; dahil ve hariç tutulan işlemler baştan nettir.",
  },
];

const HOW_WE_WORK = [
  { step: "01", title: "Hizmeti seç", desc: "Web tasarımı, kurulum veya aylık 120 dk destek paketini incele." },
  { step: "02", title: "Shopier üzerinden satın al", desc: "Güvenli Shopier ödeme ekranı üzerinden siparişini tamamla." },
  { step: "03", title: "Müşteri hesabına giriş yap", desc: "E-posta doğrulamasıyla aktifleşen müşteri numarana eriş." },
  { step: "04", title: "Talebini oluştur", desc: "Tasarım briefini doldur veya destek talebi / randevu aç." },
  { step: "05", title: "Süreci takip et", desc: "Tasarım aşamalarını, revizyonları ve destek dakikalarını canlı izle." },
  { step: "06", title: "Hizmetini teslim al", desc: "Kendi hostinginde yayına alınan siteni ve çözülen işlemlerini teslim al." },
];

export default function HomePage() {
  const packageHighlights = [
    MOCK_PACKAGES.find((p) => p.slug === "web-tasarim-kurumsal"),
    MOCK_PACKAGES.find((p) => p.slug === "kurulum-yapilandirma"),
    MOCK_PACKAGES.find((p) => p.slug === "aylik-uzaktan-destek-120"),
  ].filter((p): p is NonNullable<typeof p> => Boolean(p));

  const homeFaqs = MOCK_FAQS.slice(0, 4);
  const conceptPreview = MOCK_PORTFOLIO.slice(0, 3);

  return (
    <PublicLayout>
      <JsonLd data={buildOrganizationJsonLd()} />
      <JsonLd data={buildWebSiteJsonLd()} />

      {/* 1. Hero */}
      <section className="border-b border-[var(--color-border)] bg-[var(--color-background)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <Badge variant="brand">POK.COM.TR · Web Tasarım · Kurulum · Uzaktan Destek</Badge>
            <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight leading-[1.12] text-[var(--color-text)]">
              İşinizi dijital dünyaya{" "}
              <span className="text-[var(--color-primary)]">taşıyoruz.</span>
            </h1>
            <p className="text-base sm:text-lg text-[var(--color-text-muted)] max-w-2xl leading-relaxed">
              Kişiye özel web sitesi tasarımı, kurulum ve uzaktan teknik destek hizmetleriyle dijital
              ihtiyaçlarınız için tek noktadan çözüm sunuyoruz.
            </p>
            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 pt-1">
              <Link
                to="/hizmetler"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)] transition-colors"
              >
                <span>Hizmetleri Keşfet</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                to="/paketler"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] font-medium text-sm hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
              >
                <span>Paketleri İncele</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <Card className="p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                    Mülkiyet İlkesi
                  </div>
                  <div className="text-base font-bold mt-1">Altyapı Sizin Adınıza Kalır</div>
                </div>
                <ShieldCheck className="w-6 h-6 text-[var(--color-primary)] shrink-0" aria-hidden="true" />
              </div>

              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                POK hosting veya alan adı satıcısı değildir. Alan adı, hosting ve kurumsal e-posta
                hesaplarınız kendi adınıza kayıtlı kalır; biz tasarım, kurulum ve teknik desteği
                sağlarız.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-3">
                  <div className="font-semibold text-[var(--color-primary)]">Web &amp; Kurulum</div>
                  <div className="text-[var(--color-text-muted)] mt-1">
                    HTML, CSS, JS, PHP · DNS, SSL ve E-posta
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-3">
                  <div className="font-semibold text-[var(--color-primary)]">120 Dk / Ay Destek</div>
                  <div className="text-[var(--color-text-muted)] mt-1">
                    AnyDesk · Windows, macOS, Linux
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* 2. Üç Ana Hizmet Kartı */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
              Hizmet Alanlarımız
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold mt-1">Üç Temel Çözüm Tek Platformda</h2>
          </div>
          <Link to="/hizmetler" className="text-sm font-medium text-[var(--color-primary)] hover:underline">
            Tüm hizmet detayları →
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="hover:border-[var(--color-primary)] transition-colors">
            <CardBody className="space-y-4">
              <div className="w-11 h-11 rounded-lg bg-[var(--color-surface-elevated)] border border-[var(--color-border)] flex items-center justify-center">
                <Globe className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-bold">1. Kişiye Özel Web Tasarımı</h3>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                Kurumsal, kişisel tanıtım, portföy ve blog siteleri. Mobil uyumlu geliştirme, temel SEO,
                iletişim formları, revizyon takibi ve kendi hostinginize yayınlama.
              </p>
              <Link
                to="/hizmetler/web-sitesi-tasarimi"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline"
              >
                <span>Web Tasarım Detayları</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </CardBody>
          </Card>

          <Card className="hover:border-[var(--color-primary)] transition-colors">
            <CardBody className="space-y-4">
              <div className="w-11 h-11 rounded-lg bg-[var(--color-surface-elevated)] border border-[var(--color-border)] flex items-center justify-center">
                <Wrench className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-bold">2. Alan Adı, Hosting ve E-posta Kurulum Desteği</h3>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                Satın alma rehberliği, DNS/nameserver ve SSL kurulumu; Outlook, Thunderbird, Android,
                iPhone, Windows, macOS ve Linux kurumsal e-posta yapılandırması.
              </p>
              <Link
                to="/hizmetler/kurulum-destegi"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline"
              >
                <span>Kurulum Desteği Detayları</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </CardBody>
          </Card>

          <Card className="hover:border-[var(--color-primary)] transition-colors">
            <CardBody className="space-y-4">
              <div className="w-11 h-11 rounded-lg bg-[var(--color-surface-elevated)] border border-[var(--color-border)] flex items-center justify-center">
                <Headphones className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-bold">3. Aylık Uzaktan Teknik Destek</h3>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                Aylık 120 dakika randevulu destek hakkı. AnyDesk ile Windows, macOS ve Linux
                cihazlarda yazılım, internet, e-posta ve web sorunlarının çözümü.
              </p>
              <Link
                to="/hizmetler/teknik-destek"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline"
              >
                <span>Teknik Destek Detayları</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </CardBody>
          </Card>
        </div>
      </section>

      {/* 3. Neden POK? */}
      <section className="border-y border-[var(--color-border)] bg-[var(--color-surface)]/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
          <div className="max-w-2xl">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
              Neden POK?
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold mt-1">
              Sürdürülebilir, şeffaf ve teknik temelli hizmet anlayışı
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {WHY_POK.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.title}>
                  <CardBody className="space-y-2.5">
                    <Icon className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
                    <h3 className="text-base font-bold">{item.title}</h3>
                    <p className="text-xs sm:text-sm text-[var(--color-text-muted)] leading-relaxed">
                      {item.desc}
                    </p>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Nasıl Çalışıyoruz? */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
            Süreç Akışı
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold mt-1">Nasıl Çalışıyoruz?</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {HOW_WE_WORK.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 flex items-start gap-4"
            >
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-mono font-bold text-sm shrink-0">
                {item.step}
              </span>
              <div>
                <h3 className="text-sm font-bold">{item.title}</h3>
                <p className="text-xs text-[var(--color-text-muted)] mt-1 leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. Paket Tanıtımı */}
      <section className="border-y border-[var(--color-border)] bg-[var(--color-surface)]/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                Paket Yapısı
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold mt-1">
                Web Tasarım, Kurulum ve Aylık Destek Paketleri
              </h2>
            </div>
            <Link to="/paketler" className="text-sm font-medium text-[var(--color-primary)] hover:underline">
              Tüm paketleri karşılaştır →
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {packageHighlights.map((pkg) => (
              <Card key={pkg.slug} className={pkg.highlighted ? "border-[var(--color-primary)]" : ""}>
                <CardBody className="space-y-4">
                  <Badge variant={pkg.highlighted ? "brand" : "neutral"}>{pkg.categoryLabel}</Badge>
                  <div>
                    <h3 className="text-lg font-bold">{pkg.name}</h3>
                    <p className="text-xs text-[var(--color-text-muted)] mt-1">{pkg.summary}</p>
                  </div>
                  <div className="text-xs font-semibold text-[var(--color-primary)] py-2 border-y border-[var(--color-border)]">
                    {formatCurrencyTry(pkg.priceKurus)}
                  </div>
                  <ul className="space-y-2 text-xs text-[var(--color-text-muted)]">
                    {pkg.included.slice(0, 3).map((inc) => (
                      <li key={inc} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-primary)] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{inc}</span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    to="/paketler"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline pt-1"
                  >
                    <span>Kapsam ve detayları incele</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </CardBody>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Portföy Önizlemesi (Konsept / Demo) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
              Konsept Çalışmalar
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold mt-1">Portföy Önizlemesi (Konsept / Demo)</h2>
          </div>
          <Link to="/portfoy" className="text-sm font-medium text-[var(--color-primary)] hover:underline">
            Portföy galerisini aç →
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {conceptPreview.map((item) => (
            <Card key={item.id}>
              <CardBody className="space-y-3">
                <ConceptPreviewGraphic category={item.category} alt={item.altText} />
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="neutral">{item.category}</Badge>
                  <Badge variant="warning">{item.badgeText}</Badge>
                </div>
                <h3 className="text-base font-bold">{item.title}</h3>
                <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">{item.description}</p>
              </CardBody>
            </Card>
          ))}
        </div>
      </section>

      {/* 7. SSS Önizleme */}
      <section className="border-t border-[var(--color-border)] bg-[var(--color-surface)]/40">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                Merak Edilenler
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold mt-1">Sık Sorulan Sorular</h2>
            </div>
            <Link
              to="/sikca-sorulan-sorular"
              className="text-sm font-medium text-[var(--color-primary)] hover:underline"
            >
              Tüm 15 soruyu incele →
            </Link>
          </div>
          <FaqAccordion items={homeFaqs} />
        </div>
      </section>

      {/* 8. Son Çağrı */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12">
        <div className="rounded-2xl border border-[var(--color-primary)]/50 bg-[var(--color-surface)] p-8 sm:p-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-extrabold">
              Hazır mısınız?{" "}
              <span className="text-[var(--color-primary)]">Dijital projenizi birlikte başlatalım.</span>
            </h2>
            <p className="text-sm sm:text-base text-[var(--color-text-muted)]">
              İhtiyacınıza uygun web tasarım, kurulum veya aylık 120 dakika destek paketini inceleyin
              veya bizimle doğrudan iletişime geçin.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/paketler"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)]"
            >
              <span>Paketleri İncele</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              to="/iletisim"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-[var(--color-text)] font-medium text-sm hover:border-[var(--color-primary)]"
            >
              <span>İletişime Geç</span>
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
