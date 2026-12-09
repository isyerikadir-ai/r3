import { Link } from "react-router";
import { ArrowRight, CheckCircle2, Globe, Headphones, ShieldCheck, Wrench } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { Badge, Card, CardBody } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "POK | Web Sitesi Tasarımı, Kurulum ve Uzaktan Teknik Destek",
    description:
      "POK.COM.TR ile kişiye ve kuruma özel web sitesi tasarımı, domain/hosting/e-posta kurulum desteği ve aylık 120 dakika AnyDesk uzaktan teknik destek.",
    path: "/",
  });
}

export default function HomePage() {
  return (
    <PublicLayout>
      {/* Hero */}
      <section className="border-b border-[var(--color-border)] bg-[var(--color-background)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <Badge variant="brand">Türkiye Geneli · Web, Kurulum &amp; Teknik Destek</Badge>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight text-[var(--color-text)]">
              Web siteniz, kurulumunuz ve teknik desteğiniz{" "}
              <span className="text-[var(--color-primary)]">tek profesyonel panelde.</span>
            </h1>
            <p className="text-base sm:text-lg text-[var(--color-text-muted)] max-w-2xl leading-relaxed">
              POK.COM.TR; bireysel müşterilere ve işletmelere özel web tasarım, alan adı–hosting–e-posta
              kurulumu ve aylık 120 dakika AnyDesk uzaktan teknik destek sunar.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                to="/paketler"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)] transition-colors"
              >
                <span>Paketleri İncele</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/iletisim"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] font-medium text-sm hover:border-[var(--color-primary)] transition-colors"
              >
                <span>İletişime Geç</span>
              </Link>
              <Link
                to="/panel"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-[var(--color-text)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] text-sm font-medium transition-colors"
              >
                <span>Müşteri Paneli (Demo)</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <Card className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                  Şeffaf İş Modeli
                </span>
                <ShieldCheck className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
              <h2 className="text-lg font-bold text-[var(--color-text)]">
                Alan adı, hosting ve e-posta hesaplarınız sizin adınıza kalır.
              </h2>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                POK bir hosting veya alan adı satıcısı değildir. Altyapı hesaplarınızı doğrudan kendi
                sağlayıcınızdan alırsınız; biz tasarım, kurulum ve teknik desteği üstleniriz.
              </p>
              <ul className="space-y-2.5 pt-2 border-t border-[var(--color-border)] text-xs text-[var(--color-text)]">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                  <span>Shopier güvencesiyle ödeme; kart bilgisi saklanmaz</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                  <span>Aylık 120 dk (2 saat) şeffaf AnyDesk destek sayacı</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                  <span>Randevu takvimi ve tek panelden sipariş takibi</span>
                </li>
              </ul>
            </Card>
          </div>
        </div>
      </section>

      {/* 3 Ana Hizmet */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
              Hizmet Kapsamımız
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold mt-1">Üç Temel Bilişim Hizmeti</h2>
          </div>
          <Link to="/hizmetler" className="text-sm font-medium text-[var(--color-primary)] hover:underline">
            Tüm hizmetleri görüntüle →
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="hover:border-[var(--color-primary)] transition-colors">
            <CardBody className="space-y-4">
              <div className="w-10 h-10 rounded-lg bg-[var(--color-surface-elevated)] border border-[var(--color-border)] flex items-center justify-center">
                <Globe className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
              <h3 className="text-lg font-bold">Web Sitesi Tasarımı</h3>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                Kurumsal, kişisel tanıtım, portföy ve blog siteleri. Mobil uyumlu arayüz, temel SEO,
                iletişim formları, mevcut hostinginize kurulum ve SSL yayına alma.
              </p>
              <Link
                to="/hizmetler/web-sitesi-tasarimi"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline"
              >
                <span>Detayları incele</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </CardBody>
          </Card>

          <Card className="hover:border-[var(--color-primary)] transition-colors">
            <CardBody className="space-y-4">
              <div className="w-10 h-10 rounded-lg bg-[var(--color-surface-elevated)] border border-[var(--color-border)] flex items-center justify-center">
                <Wrench className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
              <h3 className="text-lg font-bold">Kurulum ve Yapılandırma</h3>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                Domain/hosting satın alma rehberliği, DNS/nameserver ve SSL ayarı; Outlook,
                Thunderbird, Android, iPhone, Windows, macOS ve Linux e-posta kurulumu.
              </p>
              <Link
                to="/hizmetler/kurulum-destegi"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline"
              >
                <span>Detayları incele</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </CardBody>
          </Card>

          <Card className="hover:border-[var(--color-primary)] transition-colors">
            <CardBody className="space-y-4">
              <div className="w-10 h-10 rounded-lg bg-[var(--color-surface-elevated)] border border-[var(--color-border)] flex items-center justify-center">
                <Headphones className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
              <h3 className="text-lg font-bold">Aylık Uzaktan Destek (120 Dk)</h3>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                Windows, macOS ve Linux için AnyDesk uzaktan destek. Program kurulumu, bağlantı ve
                e-posta sorunları, DNS/hosting yardımı ve temel web bakımı.
              </p>
              <Link
                to="/hizmetler/teknik-destek"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline"
              >
                <span>Detayları incele</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </CardBody>
          </Card>
        </div>
      </section>
    </PublicLayout>
  );
}
