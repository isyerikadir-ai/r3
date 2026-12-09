import { useLoaderData, useLocation, type LoaderFunctionArgs } from "react-router";
import { ADMIN_MENU_ITEMS } from "~/components/layout/navigationData";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";
import { requireManagementContext } from "~/server/auth/session";

const STAGE_MAPPING: Record<string, { stage: string; description: string }> = {
  "/yonetim/briefler": {
    stage: "Sonraki Adım (Proje Brief Akışı)",
    description: "Müşteri brief formları ve onay akışı ilgili modül veritabanı tablolarına (project_briefs) bağlı olarak açılacaktır.",
  },
  "/yonetim/revizyonlar": {
    stage: "Sonraki Adım (Revizyon Yönetimi)",
    description: "Revizyon kota takibi veritabanı tablosu (revisions) hazırlanmıştır.",
  },
  "/yonetim/ek-hizmetler": {
    stage: "Paket Yönetimi (/yonetim/destek-paketleri)",
    description: "Ek hizmet tanımlarını Hizmet & Paket Yönetimi (/yonetim/destek-paketleri) ekranından oluşturabilirsiniz.",
  },
  "/yonetim/abonelikler": {
    stage: "Aşama 6 (Abonelik ve Haklar)",
    description: "Aylık destek dönemi takibi Aşama 6'da randevu ve 120 dakika sayacıyla genişletilecektir (otomatik kart çekimi yoktur).",
  },
  "/yonetim/dosyalar": {
    stage: "Aşama 7 (Cloudflare R2)",
    description: "Özel imzalı dosya depolama ve teslimat dosyaları Cloudflare R2 bağlantısı ile Aşama 7'de açılacaktır.",
  },
  "/yonetim/bildirimler": {
    stage: "Aşama 6–7 (Bildirim Servisi)",
    description: "E-posta ve sistem bildirim kayıtları (notifications) şeması hazırdır; gerçek gönderim servisi sonraki aşamalarda bağlanacaktır.",
  },
};

export async function loader({ request }: LoaderFunctionArgs) {
  await requireManagementContext(request);
  return { ok: true };
}

export function meta({ location }: { location: { pathname: string } }) {
  const active = ADMIN_MENU_ITEMS.find((i) => i.to === location.pathname);
  return buildPageMeta({
    title: `Yönetim · ${active?.label ?? "Modül"}`,
    description: "POK.COM.TR yönetici paneli hazırlık modülü.",
    path: location.pathname,
    noIndex: true,
  });
}

export default function YonetimSectionPage() {
  const { pathname } = useLocation();
  useLoaderData<typeof loader>();
  const activeMenu = ADMIN_MENU_ITEMS.find((item) => item.to === pathname);
  const title = activeMenu?.label ?? "Yönetim Modülü";
  const stageInfo = STAGE_MAPPING[pathname] ?? {
    stage: "Sonraki Aşama",
    description: "Bu modül için veritabanı şeması hazırlanmıştır; işlem akışı sonraki geliştirme aşamalarında bağlanacaktır.",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">{title}</h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Bu modülün veritabanı şeması Aşama 4 ile hazırlanmıştır; henüz gerçek entegrasyon verisi gösterilmemektedir.
          </p>
        </div>
        <Badge variant="neutral">{stageInfo.stage}</Badge>
      </div>

      <Alert variant="info" title="Hazırlık Durumundaki Modül">
        {stageInfo.description}
      </Alert>

      <Card>
        <CardHeader title={`${title} · Henüz Kullanılabilir Değil`} />
        <CardBody>
          <EmptyState
            title="Sahte satış veya destek kaydı gösterilmiyor"
            description="POK veri doğruluğu kuralı gereği gerçek Shopier ödemesi, randevu veya destek kaydı oluşmadan yapay satırlar üretilmez. Aktif Aşama 4 ekranları: Genel Bakış, Müşteriler, Web Tasarım Projeleri, Paketler, Yetkiler, Ayarlar ve Güvenlik Kayıtları."
          />
        </CardBody>
      </Card>
    </div>
  );
}
