import { useLoaderData, useLocation, type LoaderFunctionArgs } from "react-router";
import { ADMIN_MENU_ITEMS } from "~/components/layout/navigationData";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";
import { requireManagementContext } from "~/server/auth/session";

const STAGE_MAPPING: Record<string, { stage: string; description: string }> = {
  "/yonetim/siparisler": {
    stage: "Aşama 5 (Shopier ve Sipariş)",
    description: "Gerçek Shopier sipariş doğrulama ve snapshot kayıtları Aşama 5'te etkinleştirilecektir.",
  },
  "/yonetim/shopier-odemeleri": {
    stage: "Aşama 5 (Shopier ve Ödeme)",
    description: "Shopier ödeme bildirimleri ve imza doğrulama akışı Aşama 5'te bağlanacaktır.",
  },
  "/yonetim/briefler": {
    stage: "Aşama 5–6 (Proje Akışı)",
    description: "Müşteri brief formları ve onay akışı ilgili modül veritabanı tablolarına (project_briefs) bağlı olarak açılacaktır.",
  },
  "/yonetim/revizyonlar": {
    stage: "Aşama 5–6 (Revizyon Yönetimi)",
    description: "Revizyon kota takibi veritabanı tablosu (revisions) hazırlanmıştır; müşteri sipariş akışıyla birlikte açılacaktır.",
  },
  "/yonetim/destek-talepleri": {
    stage: "Aşama 6 (Destek Sistemi)",
    description: "Destek talepleri tablosu (support_tickets) hazırdır; bilet yaşam döngüsü Aşama 6'da bağlanacaktır.",
  },
  "/yonetim/whatsapp-talepleri": {
    stage: "Aşama 6 (WhatsApp Business)",
    description: "WhatsApp Business mesaj eşleştirme ve webhook entegrasyonu Aşama 6'da geliştirilecektir.",
  },
  "/yonetim/randevular": {
    stage: "Aşama 6 (Randevu Takvimi)",
    description: "Çakışmasız randevu rezervasyonu ve Europe/Istanbul takvimi Aşama 6'da etkinleştirilecektir.",
  },
  "/yonetim/calisma-saatleri": {
    stage: "Aşama 6 (Müsaitlik Kuralları)",
    description: "Temel çalışma saatleri ve tatil notunu Sistem Ayarları üzerinden düzenleyebilirsiniz; kural tabanlı takvim Aşama 6'da açılacaktır.",
  },
  "/yonetim/destek-dakikalari": {
    stage: "Aşama 6 (120 Dakika Sistemi)",
    description: "AnyDesk seans bazlı 120 dakika kullanım ve ek dakika kayıtları Aşama 6'da bağlanacaktır.",
  },
  "/yonetim/ek-hizmetler": {
    stage: "Aşama 4–5 (Paket Yönetimi)",
    description: "Ek hizmet tanımlarını Hizmet & Paket Yönetimi (/yonetim/destek-paketleri) ekranından oluşturabilirsiniz.",
  },
  "/yonetim/abonelikler": {
    stage: "Aşama 5–6 (Abonelik ve Haklar)",
    description: "Aylık yenileme ve entitlement takibi (subscriptions, support_entitlements) ödeme entegrasyonuyla birlikte açılacaktır.",
  },
  "/yonetim/iptal-iadeler": {
    stage: "Aşama 5 (İade ve İptal)",
    description: "Shopier sipariş iptal/iade akışı Aşama 5'te etkinleştirilecektir.",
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
