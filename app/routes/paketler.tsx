import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, Modal, useToast } from "~/components/ui";
import { MOCK_PACKAGES, type MockServicePackage } from "~/data/mock/pokData";
import { formatCurrencyTry } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Paketler",
    description:
      "POK.COM.TR web tasarım, kurulum desteği ve aylık 120 dakika uzaktan teknik destek paketleri.",
    path: "/paketler",
  });
}

export default function PaketlerPage() {
  const [selectedPkg, setSelectedPkg] = useState<MockServicePackage | null>(null);
  const { pushToast } = useToast();

  return (
    <PublicLayout>
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
        <div className="space-y-3">
          <Badge variant="brand">Hizmet Paketleri</Badge>
          <h1 className="text-3xl sm:text-4xl font-bold">Karşılaştırmalı POK Paketleri</h1>
          <p className="text-[var(--color-text-muted)] max-w-2xl">
            Paket fiyatları, sayfa sayıları ve revizyon hakları yönetici panelinden dinamik olarak
            belirlenir. Henüz kesinleşmemiş fiyatlar aşağıda sabitlenmeden gösterilmiştir.
          </p>
        </div>

        <Alert variant="info" title="Aşama 1 Bilgi Notu (Shopier Ödeme Henüz Bağlı Değil)">
          Shopier entegrasyonu Aşama 5&apos;te bağlanacaktır. &quot;Satın Al (Önizleme)&quot; düğmesi şu an
          yerel akış önizlemesini gösterir; gerçek tahsilat yapmaz.
        </Alert>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {MOCK_PACKAGES.map((pkg) => (
            <Card
              key={pkg.slug}
              className={`flex flex-col justify-between ${
                pkg.highlighted ? "border-[var(--color-primary)]" : ""
              }`}
            >
              <CardBody className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={pkg.highlighted ? "brand" : "neutral"}>{pkg.pageLimitLabel}</Badge>
                </div>
                <div>
                  <h2 className="text-lg font-bold">{pkg.name}</h2>
                  <p className="text-xs text-[var(--color-text-muted)] mt-1">{pkg.summary}</p>
                </div>
                <div className="py-3 border-y border-[var(--color-border)]">
                  <div className="text-sm font-bold text-[var(--color-primary)]">
                    {formatCurrencyTry(pkg.priceKurus)}
                  </div>
                  <div className="text-[11px] text-[var(--color-text-muted)] mt-0.5">{pkg.billingLabel}</div>
                </div>
                <ul className="space-y-2 text-xs text-[var(--color-text-muted)]">
                  {pkg.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-primary)] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </CardBody>
              <div className="p-5 pt-0">
                <Button
                  variant={pkg.highlighted ? "primary" : "outline"}
                  className="w-full"
                  onClick={() => setSelectedPkg(pkg)}
                >
                  Satın Al (Önizleme)
                </Button>
              </div>
            </Card>
          ))}
        </div>

        <Modal
          open={Boolean(selectedPkg)}
          onClose={() => setSelectedPkg(null)}
          title={selectedPkg?.name ?? ""}
          description="Shopier Satın Alma Akışı Önizlemesi (Demo)"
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
                    title: "Demo Önizleme",
                    description: "Gerçek Shopier yönlendirmesi Aşama 5'te aktif edilecektir.",
                  });
                }}
              >
                Akışı Simüle Et
              </Button>
            </>
          }
        >
          <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
            Canlı sistemde bu adımda giriş kontrolü yapılır, seçtiğiniz paket korunur, sunucuda benzersiz
            sipariş referansı (<code className="text-[var(--color-primary)]">ORD-2026-xxxxxx</code>)
            oluşturulur ve Shopier ödeme ekranına yönlendirilirsiniz.
          </p>
        </Modal>
      </section>
    </PublicLayout>
  );
}
