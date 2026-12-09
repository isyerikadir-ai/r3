import { desc, eq } from "drizzle-orm";
import { useLoaderData, useLocation, type LoaderFunctionArgs } from "react-router";
import { ADMIN_MENU_ITEMS } from "~/components/layout";
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  DemoBanner,
  EmptyState,
  Table,
} from "~/components/ui";
import {
  MOCK_APPOINTMENTS,
  MOCK_CUSTOMER_ORDERS,
  MOCK_CUSTOMER_PROJECTS,
  MOCK_PACKAGES,
  MOCK_SUPPORT_TICKETS,
  MOCK_WORKING_HOURS,
} from "~/data/mock/pokData";
import { formatCurrencyTry, formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requireAdminContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { auditLogs, customers, users } from "~/server/db/schema";

export async function loader({ request }: LoaderFunctionArgs) {
  await requireAdminContext(request);
  const { db } = getLocalDatabase();

  const realCustomers = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      accountStatus: users.accountStatus,
      emailVerified: users.emailVerified,
      customerCode: customers.customerCode,
      createdAt: users.createdAt,
    })
    .from(users)
    .leftJoin(customers, eq(customers.userId, users.id))
    .orderBy(desc(users.createdAt))
    .limit(50);

  const realAuditLogs = await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(50);

  return { realCustomers, realAuditLogs };
}

export function meta({ location }: { location: { pathname: string } }) {
  return buildPageMeta({
    title: "Yönetici Paneli",
    description: "POK yönetici paneli modülü.",
    path: location.pathname,
    noIndex: true,
  });
}

export default function YonetimSectionPage() {
  const { pathname } = useLocation();
  const { realCustomers, realAuditLogs } = useLoaderData<typeof loader>();
  const activeMenu = ADMIN_MENU_ITEMS.find((item) => item.to === pathname);
  const title = activeMenu?.label ?? "Yönetim Modülü";

  return (
    <div className="space-y-6">
      {pathname !== "/yonetim/musteriler" && pathname !== "/yonetim/guvenlik-kayitlari" && (
        <DemoBanner area={`Yönetim · ${title}`} />
      )}

      {pathname === "/yonetim/musteriler" && (
        <Card>
          <CardHeader title="Kayıtlı Müşteriler ve Müşteri Numaraları" />
          <CardBody>
            <Table
              rowKey={(r) => r.userId}
              data={realCustomers}
              columns={[
                {
                  key: "code",
                  header: "Müşteri No",
                  render: (r) => (
                    <span className="font-mono text-[var(--color-primary)]">
                      {r.customerCode ?? "Doğrulama Bekleniyor"}
                    </span>
                  ),
                },
                { key: "name", header: "Ad Soyad", render: (r) => r.name },
                { key: "email", header: "E-posta", render: (r) => r.email },
                { key: "role", header: "Rol", render: (r) => <Badge variant="neutral">{r.role}</Badge> },
                {
                  key: "status",
                  header: "Hesap Durumu",
                  render: (r) => (
                    <Badge variant={r.accountStatus === "active" ? "success" : "warning"}>
                      {r.accountStatus}
                    </Badge>
                  ),
                },
              ]}
            />
          </CardBody>
        </Card>
      )}

      {(pathname === "/yonetim/siparisler" || pathname === "/yonetim/shopier-odemeleri") && (
        <Card>
          <CardHeader title={`${title} (Demo)`} />
          <CardBody>
            <Table
              rowKey={(r) => r.orderCode}
              data={MOCK_CUSTOMER_ORDERS}
              columns={[
                { key: "code", header: "Sipariş No", render: (r) => <span className="font-mono">{r.orderCode}</span> },
                { key: "prod", header: "Ürün", render: (r) => r.productName },
                { key: "amt", header: "Tutar", render: (r) => formatCurrencyTry(r.amountKurus) },
                { key: "st", header: "Ödeme", render: (r) => <Badge variant="warning">{r.paymentStatus}</Badge> },
              ]}
            />
          </CardBody>
        </Card>
      )}

      {(pathname === "/yonetim/projeler" ||
        pathname === "/yonetim/briefler" ||
        pathname === "/yonetim/revizyonlar") && (
        <Card>
          <CardHeader title={`${title} (Demo)`} />
          <CardBody>
            <Table
              rowKey={(r) => r.projectCode}
              data={MOCK_CUSTOMER_PROJECTS}
              columns={[
                { key: "code", header: "Proje Kodu", render: (r) => <span className="font-mono">{r.projectCode}</span> },
                { key: "title", header: "Başlık", render: (r) => r.title },
                { key: "st", header: "Aşama", render: (r) => <Badge variant="info">{r.status}</Badge> },
                { key: "rev", header: "Revizyon", render: (r) => r.revisionQuota },
              ]}
            />
          </CardBody>
        </Card>
      )}

      {(pathname === "/yonetim/destek-talepleri" || pathname === "/yonetim/whatsapp-talepleri") && (
        <Card>
          <CardHeader title={`${title} (Demo)`} />
          <CardBody>
            <Table
              rowKey={(r) => r.ticketCode}
              data={MOCK_SUPPORT_TICKETS}
              columns={[
                { key: "code", header: "Talep No", render: (r) => <span className="font-mono">{r.ticketCode}</span> },
                { key: "cust", header: "Müşteri No", render: (r) => <span className="font-mono">{r.customerCode}</span> },
                { key: "src", header: "Kaynak", render: (r) => r.source },
                { key: "sub", header: "Konu", render: (r) => r.subject },
                { key: "st", header: "Durum", render: (r) => <Badge variant="brand">{r.status}</Badge> },
              ]}
            />
          </CardBody>
        </Card>
      )}

      {pathname === "/yonetim/randevular" && (
        <Card>
          <CardHeader title="Randevu Takvimi (TSİ · Demo)" />
          <CardBody>
            <Table
              rowKey={(r) => r.id}
              data={MOCK_APPOINTMENTS}
              columns={[
                { key: "cust", header: "Müşteri", render: (r) => <span className="font-mono">{r.customerCode}</span> },
                { key: "dt", header: "Saat (TSİ)", render: (r) => formatDateTimeIstanbul(r.startUtc) },
                { key: "dur", header: "Süre", render: (r) => `${r.durationMin} dk` },
                { key: "st", header: "Durum", render: (r) => <Badge variant="success">{r.status}</Badge> },
              ]}
            />
          </CardBody>
        </Card>
      )}

      {pathname === "/yonetim/calisma-saatleri" && (
        <Card>
          <CardHeader title="Yönetilebilir Çalışma Saatleri (Demo)" />
          <CardBody>
            <Table
              rowKey={(r) => r.day}
              data={MOCK_WORKING_HOURS}
              columns={[
                { key: "day", header: "Gün", render: (r) => <span className="font-semibold">{r.day}</span> },
                { key: "rule", header: "Kural (TSİ)", render: (r) => r.rule },
              ]}
            />
          </CardBody>
        </Card>
      )}

      {(pathname === "/yonetim/destek-paketleri" || pathname === "/yonetim/ek-hizmetler") && (
        <Card>
          <CardHeader title={`${title} (Yönetici Fiyat/Kota Ayar Alanı · Demo)`} />
          <CardBody>
            <Table
              rowKey={(r) => r.slug}
              data={MOCK_PACKAGES}
              columns={[
                { key: "name", header: "Paket", render: (r) => r.name },
                { key: "lim", header: "Kapsam", render: (r) => r.pageLimitLabel },
                { key: "price", header: "Fiyat", render: (r) => formatCurrencyTry(r.priceKurus) },
              ]}
            />
          </CardBody>
        </Card>
      )}

      {pathname === "/yonetim/guvenlik-kayitlari" && (
        <Card>
          <CardHeader title="Güvenlik ve İşlem Kayıtları" />
          <CardBody>
            <Table
              rowKey={(r) => r.id}
              data={realAuditLogs}
              columns={[
                { key: "actor", header: "Aktör", render: (r) => r.actorUserId ?? "system" },
                { key: "act", header: "Aksiyon", render: (r) => <span className="font-mono">{r.action}</span> },
                { key: "tgt", header: "Hedef", render: (r) => `${r.targetType}:${r.targetId}` },
                {
                  key: "dt",
                  header: "Zaman (TSİ)",
                  render: (r) => formatDateTimeIstanbul(new Date(r.createdAt).toISOString()),
                },
              ]}
            />
          </CardBody>
        </Card>
      )}

      {[
        "/yonetim/destek-dakikalari",
        "/yonetim/abonelikler",
        "/yonetim/iptal-iadeler",
        "/yonetim/dosyalar",
        "/yonetim/bildirimler",
        "/yonetim/yetkiler",
        "/yonetim/ayarlar",
      ].includes(pathname) && (
        <>
          <Alert variant="info" title={`${title} — Aşama 4 / 6 Modülü`}>
            Bu yönetici ekranı tasarım iskeleti olarak hazırlanmıştır; canlı veri ve işlem kontrolleri
            veritabanı ve ilgili entegrasyon aşamalarında bağlanacaktır.
          </Alert>
          <EmptyState
            title={`${title} (Örnek Görünüm)`}
            description="Siyah-sarı tasarım sistemi ve rol bazlı yönetim düzeni içinde sonraki aşamalarda dinamik tablolar ve işlem butonlarıyla doldurulacaktır."
          />
        </>
      )}
    </div>
  );
}
