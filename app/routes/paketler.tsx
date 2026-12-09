import { useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, Modal, useToast } from "~/components/ui";
import {
  MOCK_PACKAGES,
  PACKAGE_CATEGORIES,
  type MockServicePackage,
  type PackageCategoryKey,
} from "~/data/mock/pokData";
import { SITE_CONFIG } from "~/data/siteConfig";
import { formatCurrencyTry } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Paketler",
    description:
      "POK.COM.TR paketleri: Web Tasarım Paketleri, Kurulum ve Yapılandırma Hizmetleri, Aylık 120 Dakika Teknik Destek ve Ek Destek Hizmetleri.",
    path: "/paketler",
  });
}

export default function PaketlerPage() {
  const [activeCategory, setActiveCategory] = useState<"all" | PackageCategoryKey>("all");
  const [selectedPkg, setSelectedPkg] = useState<MockServicePackage | null>(null);
  const { pushToast } = useToast();

  const visibleCategories =
    activeCategory === "all"
      ? PACKAGE_CATEGORIES
      : PACKAGE_CATEGORIES.filter((c) => c.key === activeCategory);

  return (
    <PublicLayout>
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <div className="space-y-4 max-w-3xl">
          <Badge variant="brand">Hizmet Paketleri</Badge>
          <h1 className="text-3xl sm:text-4xl font-extrabold">
            Kategorilere ayrılmış, kapsamı net POK paketleri
          </h1>
          <p className="text-[var(--color-text-muted)] text-base leading-relaxed">
            Her pakette dahil olan ve hariç tutulan işlemler açıkça belirtilmiştir. Fiyatlar yönetici
            panelinden belirleneceği için kesinleşmemiş tutarlar yerine şeffaf durum etiketi gösterilir.
          </p>
        </div>

        <Alert variant="info" title="Shopier & Fiyat Yapılandırma Durumu">
          {SITE_CONFIG.shopier.statusLabel} Bu aşamada sahte fiyat veya sahte ödeme akışı yayınlanmaz.
        </Alert>

        {/* Kategori Filtre Butonları */}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Paket kategorileri">
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === "all"}
            onClick={() => setActiveCategory("all")}
            className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              activeCategory === "all"
                ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)] border-[var(--color-primary)]"
                : "bg-[var(--color-surface)] text-[var(--color-text-muted)] border-[var(--color-border)] hover:text-[var(--color-text)]"
            }`}
          >
            Tüm Kategoriler
          </button>
          {PACKAGE_CATEGORIES.map((cat) => (
            <button
              key={cat.key}
              type="button"
              role="tab"
              aria-selected={activeCategory === cat.key}
              onClick={() => setActiveCategory(cat.key)}
              className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                activeCategory === cat.key
                  ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)] border-[var(--color-primary)]"
                  : "bg-[var(--color-surface)] text-[var(--color-text-muted)] border-[var(--color-border)] hover:text-[var(--color-text)]"
              }`}
            >
              {cat.title}
            </button>
          ))}
        </div>

        {/* Kategorize Paket Bölümleri */}
        <div className="space-y-12">
          {visibleCategories.map((cat) => {
            const packages = MOCK_PACKAGES.filter((p) => p.category === cat.key);
            return (
              <div key={cat.key} className="space-y-5">
                <div className="border-b border-[var(--color-border)] pb-3">
                  <h2 className="text-xl sm:text-2xl font-bold">{cat.title}</h2>
                  <p className="text-xs sm:text-sm text-[var(--color-text-muted)] mt-1">{cat.subtitle}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {packages.map((pkg) => (
                    <Card
                      key={pkg.slug}
                      className={`flex flex-col justify-between ${
                        pkg.highlighted ? "border-[var(--color-primary)]" : ""
                      }`}
                    >
                      <CardBody className="space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge variant={pkg.highlighted ? "brand" : "neutral"}>{pkg.pageLimitLabel}</Badge>
                          <span className="text-[11px] text-[var(--color-text-muted)]">
                            {pkg.revisionLimitLabel}
                          </span>
                        </div>

                        <div>
                          <h3 className="text-xl font-bold">{pkg.name}</h3>
                          <p className="text-xs sm:text-sm text-[var(--color-text-muted)] mt-1.5 leading-relaxed">
                            {pkg.summary}
                          </p>
                        </div>

                        <div className="py-3 px-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
                          <div className="text-xs text-[var(--color-text-muted)]">Fiyat</div>
                          <div className="text-sm font-bold text-[var(--color-primary)] mt-0.5">
                            {formatCurrencyTry(pkg.priceKurus)}
                          </div>
                          <div className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                            {pkg.billingLabel}
                          </div>
                        </div>

                        <div className="grid sm:grid-cols-2 gap-4 pt-1">
                          <div className="space-y-2">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                              Dahil Olan İşlemler
                            </h4>
                            <ul className="space-y-1.5 text-xs text-[var(--color-text)]">
                              {pkg.included.map((item) => (
                                <li key={item} className="flex items-start gap-1.5">
                                  <CheckCircle2
                                    className="w-3.5 h-3.5 text-[var(--color-primary)] shrink-0 mt-0.5"
                                    aria-hidden="true"
                                  />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="space-y-2">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#F87171]">
                              Hariç Tutulan İşlemler
                            </h4>
                            <ul className="space-y-1.5 text-xs text-[var(--color-text-muted)]">
                              {pkg.excluded.map((item) => (
                                <li key={item} className="flex items-start gap-1.5">
                                  <XCircle
                                    className="w-3.5 h-3.5 text-[#F87171] shrink-0 mt-0.5"
                                    aria-hidden="true"
                                  />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </CardBody>

                      <div className="p-5 pt-0">
                        <Button
                          variant={pkg.highlighted ? "primary" : "outline"}
                          className="w-full"
                          onClick={() => setSelectedPkg(pkg)}
                        >
                          {pkg.shopierProductUrl ? "Shopier ile Satın Al" : "Satın Al (Shopier Yapılandırma)"}
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <Modal
          open={Boolean(selectedPkg)}
          onClose={() => setSelectedPkg(null)}
          title={selectedPkg?.name ?? ""}
          description="Shopier Ürün Bağlantısı Yapılandırma Bilgisi"
          footer={
            <>
              <Button variant="ghost" onClick={() => setSelectedPkg(null)}>
                Kapat
              </Button>
              <Button
                onClick={() => {
                  setSelectedPkg(null);
                  pushToast({
                    type: "info",
                    title: "Shopier Bağlantısı Henüz Aktif Değil",
                    description: "Gerçek Shopier ödeme akışı Aşama 5'te eklenecektir.",
                  });
                }}
              >
                Bilgiyi Anladım
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-[var(--color-text-muted)] leading-relaxed">
            <p>
              Bu paket için <strong>Shopier ürün bağlantısı</strong> ve TL fiyatı henüz yönetici
              panelinden tanımlanmamıştır.
            </p>
            <p>
              Canlı sistemde bu düğmeye bastığınızda müşteri oturumunuz kontrol edilir, benzersiz sipariş
              referansı oluşturulur ve Shopier güvenli ödeme sayfasına yönlendirilirsiniz.
            </p>
          </div>
        </Modal>
      </section>
    </PublicLayout>
  );
}
