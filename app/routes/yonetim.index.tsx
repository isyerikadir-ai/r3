import { Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState, Table } from "~/components/ui";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requireManagementContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { getAdminDashboardMetrics } from "~/server/repositories/dashboardRepository";

export function meta() {
  return buildPageMeta({
    title: "Yönetici Paneli — Genel Bakış",
    description: "POK yönetici paneli gerçek veritabanı özeti.",
    path: "/yonetim",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requireManagementContext(request);
  const { db } = getLocalDatabase();
  const metrics = await getAdminDashboardMetrics(db);
  return { metrics };
}

export default function YonetimOverviewPage() {
  const { metrics } = useLoaderData<typeof loader>();

  const kpis = [
    { label: "Toplam Müşteri (Doğrulanmış)", value: metrics.totalCustomers, to: "/yonetim/musteriler" },
    { label: "Aktif Müşteri", value: metrics.activeCustomers, to: "/yonetim/musteriler?status=active" },
    { label: "Doğrulama Bekleyen Kullanıcı", value: metrics.pendingVerificationUsers, to: "/yonetim/musteriler?status=pending_email" },
    { label: "Askıya Alınan Hesaplar", value: metrics.suspendedAccounts, to: "/yonetim/musteriler?status=suspended" },
    { label: "Toplam Web Tasarım Projesi", value: metrics.totalProjects, to: "/yonetim/projeler" },
    { label: "Devam Eden Projeler", value: metrics.inProgressProjects, to: "/yonetim/projeler" },
    { label: "Teslime Hazır / Teslim Edilen", value: metrics.readyForDeliveryProjects, to: "/yonetim/projeler" },
    { label: "Aktif Hizmet Paketleri", value: metrics.activeServicePackages, to: "/yonetim/destek-paketleri" },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <Link key={kpi.label} to={kpi.to} className="block group">
            <Card className="group-hover:border-[var(--color-primary)] transition-colors">
              <CardBody className="space-y-1">
                <div className="text-xs text-[var(--color-text-muted)]">{kpi.label}</div>
                <div className="text-3xl font-bold text-[var(--color-primary)]">{kpi.value}</div>
              </CardBody>
            </Card>
          </Link>
        ))}
      </div>

      <Alert variant="info" title="Shopier Sipariş &amp; İnceleme Aktif · Destek/Randevu Aşama 6&apos;da">
        Tüm sayılar kalıcı veritabanından canlı alınmaktadır. Siparişler ve Shopier doğrulama
        kuyruğu aktif edilmiştir; destek talepleri, WhatsApp ve randevu modülleri Aşama 6&apos;da
        bağlanacaktır.
      </Alert>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader
            title="Son Kayıt Olan Kullanıcılar"
            action={
              <Link to="/yonetim/musteriler" className="text-xs text-[var(--color-primary)] hover:underline">
                Tümünü yönet →
              </Link>
            }
          />
          <CardBody>
            <Table
              rowKey={(r) => r.userId}
              data={metrics.recentCustomers}
              emptyFallback={<EmptyState title="Kayıt bulunamadı" description="Henüz kayıtlı kullanıcı yok." />}
              columns={[
                {
                  key: "code",
                  header: "Müşteri No",
                  render: (r) => (
                    <span className="font-mono whitespace-nowrap text-[var(--color-primary)]">
                      {r.customerCode ?? "Bekliyor"}
                    </span>
                  ),
                },
                { key: "name", header: "Ad Soyad", render: (r) => r.name },
                {
                  key: "st",
                  header: "Durum",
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

        <Card>
          <CardHeader
            title="Son Yönetici & Güvenlik İşlemleri"
            action={
              <Link to="/yonetim/guvenlik-kayitlari" className="text-xs text-[var(--color-primary)] hover:underline">
                Tüm kayıtlar →
              </Link>
            }
          />
          <CardBody>
            <Table
              rowKey={(r) => r.id}
              data={metrics.recentAuditLogs}
              emptyFallback={<EmptyState title="İşlem kaydı yok" description="Henüz audit log kaydı oluşmadı." />}
              columns={[
                { key: "act", header: "İşlem", render: (r) => <span className="font-mono">{r.action}</span> },
                { key: "tgt", header: "Hedef", render: (r) => `${r.targetType}:${r.targetId}` },
                {
                  key: "dt",
                  header: "Tarih (TSİ)",
                  render: (r) => formatDateTimeIstanbul(new Date(r.createdAt).toISOString()),
                },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
