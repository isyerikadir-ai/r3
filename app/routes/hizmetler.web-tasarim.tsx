import { Link } from "react-router";
import { ArrowRight, CheckCircle2, FileText, ShieldAlert } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { JsonLd } from "~/components/public/PublicBlocks";
import { Alert, Badge, Card, CardBody } from "~/components/ui";
import { buildPageMeta, buildServiceJsonLd } from "~/lib/seo";

const PATH = "/hizmetler/web-sitesi-tasarimi";
const DESC =
  "Kişiye özel web sitesi tasarımı: kurumsal, kişisel, portföy ve blog siteleri; HTML/CSS/JS geliştirme, mobil uyum, temel SEO, revizyon ve yayına alma.";

export function meta() {
  return buildPageMeta({
    title: "Web Sitesi Tasarımı Hizmeti",
    description: DESC,
    path: PATH,
  });
}

const SITE_TYPES = [
  "Kurumsal internet sitesi",
  "Kişisel tanıtım sitesi",
  "Portföy ve proje vitrini sitesi",
  "Blog ve bilgi merkezi sitesi",
];

const TECH_AND_DELIVERY = [
  "Kişiye ve markaya özel arayüz tasarımı (hazır kalıp zorunluluğu olmadan)",
  "Mobil uyumlu (responsive) tasarım — telefon, tablet ve masaüstü optimizasyonu",
  "HTML, CSS ve JavaScript ile temiz, hızlı ön yüz geliştirme",
  "İhtiyaca göre PHP veya uyumlu teknolojilerle ek yazılım geliştirme",
  "Temel SEO yapılandırması (başlıklar, meta açıklamalar, canonical ve başlık hiyerarşisi)",
  "İletişim formları, menü ve sayfa düzenlemeleri",
  "Müşterinin mevcut hosting hesabına yükleme, alan adı bağlantısı ve SSL ile yayına alma",
];

const CUSTOMER_MATERIALS = [
  "Web sitesinde yer alacak firma/kişi tanıtım metinleri ve hizmet açıklamaları",
  "Varsa logo dosyası, marka renk tercihleri ve kullanılacak görseller",
  "İletişim bilgileri ve hukuki metin içerikleri (KVKK, gizlilik vb.)",
  "15 alanlı tasarım brief formunun müşteri panelinden doldurulması",
];

export default function WebTasarimPage() {
  return (
    <PublicLayout>
      <JsonLd
        data={buildServiceJsonLd({
          name: "Web Sitesi Tasarımı Hizmeti",
          description: DESC,
          path: PATH,
          serviceType: "Web Design & Development",
        })}
      />

      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <div className="space-y-4 max-w-3xl">
          <Badge variant="brand">Web Sitesi Tasarımı</Badge>
          <h1 className="text-3xl sm:text-4xl font-extrabold leading-tight">
            Kişiye özel, mobil uyumlu ve{" "}
            <span className="text-[var(--color-primary)]">kendi hostinginizde çalışan</span> web siteleri
          </h1>
          <p className="text-base text-[var(--color-text-muted)] leading-relaxed">
            POK; hazır şablon satmak yerine markanızın ihtiyacına göre tasarlanmış, hızlı açılan ve arama
            motorlarına uyumlu internet siteleri geliştirir. Siteniz tamamen sizin alan adınız ve
            hostinginiz üzerinde yayına alınır.
          </p>
        </div>

        {/* Hazırlanan Site Türleri + Teknik Kapsam */}
        <div className="grid lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-5">
            <CardBody className="space-y-4">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">Hazırlanan Site Türleri</h2>
              <ul className="space-y-2.5 text-sm">
                {SITE_TYPES.map((t) => (
                  <li key={t} className="flex items-center gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0" aria-hidden="true" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
              <div className="pt-3 border-t border-[var(--color-border)] text-xs text-[var(--color-text-muted)] leading-relaxed">
                Paket bazlı sayfa sayısı ve revizyon hakları yönetici panelinden tanımlanır; henüz
                belirlenmemiş sabit fiyat veya keyfi sayfa sınırı uydurulmaz.
              </div>
            </CardBody>
          </Card>

          <Card className="lg:col-span-7">
            <CardBody className="space-y-4">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">
                Geliştirme, SEO ve Yayına Alma Süreci
              </h2>
              <ul className="space-y-2.5 text-sm">
                {TECH_AND_DELIVERY.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        </div>

        {/* Revizyon, Müşteri İçerikleri, Hosting/Domain */}
        <div className="grid md:grid-cols-2 gap-6">
          <Card>
            <CardBody className="space-y-3">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
                <h2 className="text-base font-bold">Müşterinin Sağlaması Gereken İçerikler</h2>
              </div>
              <ul className="space-y-2 text-xs sm:text-sm text-[var(--color-text-muted)]">
                {CUSTOMER_MATERIALS.map((m) => (
                  <li key={m} className="flex items-start gap-2">
                    <span className="text-[var(--color-primary)] font-bold">•</span>
                    <span>{m}</span>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-3">
              <h2 className="text-base font-bold">Revizyon Süreci &amp; Hosting / Alan Adı Gereksinimi</h2>
              <p className="text-xs sm:text-sm text-[var(--color-text-muted)] leading-relaxed">
                <strong>Revizyon Süreci:</strong> Tasarım önizlemesi müşteri panelinde paylaşıldıktan
                sonra paket kapsamındaki revizyon talepleriniz kayıt altına alınarak uygulanır. Her
                aşama tarih ve işlem geçmişiyle izlenir.
              </p>
              <p className="text-xs sm:text-sm text-[var(--color-text-muted)] leading-relaxed">
                <strong>Hosting ve Alan Adı:</strong> Yayına alma için müşterinin kendi adına alınmış bir
                alan adı ve hosting hesabı gerekir. Henüz almadıysanız{" "}
                <Link to="/hizmetler/kurulum-destegi" className="text-[var(--color-primary)] underline">
                  Kurulum ve Yapılandırma Desteği
                </Link>{" "}
                kapsamında satın alma rehberliği ve kurulum hizmeti sunuyoruz.
              </p>
            </CardBody>
          </Card>
        </div>

        {/* Kapsam ve Kapsam Dışı */}
        <div className="grid md:grid-cols-2 gap-6">
          <Alert variant="success" title="Hizmet Kapsamında">
            Özel tasarım, mobil uyumluluk, HTML/CSS/JS/PHP geliştirme, temel SEO, iletişim formu, kendi
            hostinginize yükleme, SSL doğrulaması ve paket revizyonları.
          </Alert>
          <Alert variant="danger" title="Hizmet Kapsamı Dışında">
            Alan adı/hosting satışı ve yenileme ücretleri, üçüncü parti ücretli lisans maliyetleri,
            sürekli aylık bakım (ayrı destek paketi kapsamındadır).
          </Alert>
        </div>

        {/* Satın Alma / Teklif Çağrısı */}
        <div className="rounded-xl border border-[var(--color-primary)]/40 bg-[var(--color-surface)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold">Web projeniz için paketleri inceleyin veya teklif isteyin</h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              Fiyatlar yönetici panelinden netleştirildiğinde Shopier üzerinden güvenli satın alma aktif edilir.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/paketler"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)]"
            >
              <span>Web Tasarım Paketleri</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              to="/iletisim"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-[var(--color-border)] text-sm font-medium hover:border-[var(--color-primary)]"
            >
              <span>Teklif / Bilgi Al</span>
            </Link>
          </div>
        </div>

        <div className="flex items-start gap-2 text-xs text-[var(--color-text-muted)]">
          <ShieldAlert className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" aria-hidden="true" />
          <span>Not: Henüz belirlenmemiş paket fiyatları yönetici panelinden güncellenir; bu sayfada tahmini fiyat yayınlanmaz.</span>
        </div>
      </section>
    </PublicLayout>
  );
}
