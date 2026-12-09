import { Alert, EmptyState } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Yeni Web Sitesi Talebi — Müşteri Paneli",
    description: "Web tasarım brief formu modülü.",
    path: "/panel/projeler/yeni-talep",
    noIndex: true,
  });
}

export default function PanelYeniWebTalebiPage() {
  return (
    <div className="space-y-6">
      <Alert variant="info" title="Yeni Web Sitesi Talebi — Hazırlık Aşaması">
        Web tasarım sipariş ve 15 alanlı brief sistemi Aşama 5–6&apos;da aktif edilecektir. Gerçek
        sipariş kaydı olmadan sahte talep oluşturulmaz.
      </Alert>
      <EmptyState
        title="Web Tasarım Brief Sistemi Henüz Kullanılabilir Değil"
        description="Shopier sipariş entegrasyonu tamamlandıktan sonra bu ekran satın alınan siparişlerle doğrudan ilişkilendirilecektir."
      />
    </div>
  );
}
