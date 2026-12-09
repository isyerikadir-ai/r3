import { useState } from "react";
import { PublicLayout } from "~/components/layout";
import { ConceptPreviewGraphic } from "~/components/public/PublicBlocks";
import { Alert, Badge, Card, CardBody } from "~/components/ui";
import {
  MOCK_PORTFOLIO,
  PORTFOLIO_CATEGORIES,
  type PortfolioCategory,
} from "~/data/mock/pokData";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Portföy",
    description:
      "POK.COM.TR konsept web tasarımı galerisi: Kurumsal, Kişisel, Portföy, Blog ve Diğer kategori örnekleri.",
    path: "/portfoy",
  });
}

export default function PortfoyPage() {
  const [selectedCategory, setSelectedCategory] = useState<"Tümü" | PortfolioCategory>("Tümü");

  const filtered =
    selectedCategory === "Tümü"
      ? MOCK_PORTFOLIO
      : MOCK_PORTFOLIO.filter((item) => item.category === selectedCategory);

  return (
    <PublicLayout>
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
        <div className="space-y-3 max-w-3xl">
          <Badge variant="brand">Portföy Galerisi</Badge>
          <h1 className="text-3xl sm:text-4xl font-extrabold">Web Tasarımı Konsept Galerisi</h1>
          <p className="text-[var(--color-text-muted)] text-base">
            Farklı sektör ve site türleri için hazırlanan arayüz yaklaşımlarımızı inceleyebilirsiniz.
          </p>
        </div>

        <Alert variant="warning" title="Konsept / Demo Tasarım Bildirimi">
          Bu galerideki projeler gerçek müşteri referansı değildir; POK tasarım standartlarını göstermek
          üzere hazırlanmış konsept (demo) tasarımlardır. Gerçek müşteri projeleri tamamlandıkça onaylı
          olarak eklenecektir.
        </Alert>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Portföy kategori filtreleri">
          {PORTFOLIO_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={selectedCategory === cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)] border-[var(--color-primary)]"
                  : "bg-[var(--color-surface)] text-[var(--color-text-muted)] border-[var(--color-border)] hover:text-[var(--color-text)]"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((item) => (
            <Card key={item.id} className="hover:border-[var(--color-primary)] transition-colors">
              <CardBody className="space-y-3.5">
                <ConceptPreviewGraphic category={item.category} alt={item.altText} />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="neutral">{item.category}</Badge>
                  <Badge variant="warning">{item.badgeText}</Badge>
                </div>
                <h2 className="text-lg font-bold">{item.title}</h2>
                <p className="text-xs font-mono text-[var(--color-primary)]">{item.stack}</p>
                <p className="text-xs sm:text-sm text-[var(--color-text-muted)] leading-relaxed">
                  {item.description}
                </p>
              </CardBody>
            </Card>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
