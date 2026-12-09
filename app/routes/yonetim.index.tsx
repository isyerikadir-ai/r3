import { Link } from "react-router";
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  DemoBanner,
  Table,
} from "~/components/ui";
import {
  MOCK_ADMIN_STATS,
  MOCK_AUDIT_LOGS,
  MOCK_SUPPORT_TICKETS,
} from "~/data/mock/pokData";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Yönetici Paneli — Genel Bakış",
    description: "POK yönetici paneli tasarım iskeleti.",
    path: "/yonetim",
    noIndex: true,
  });
}

export default function YonetimOverviewPage() {
  const kpis = [
    { label: "Toplam Müşteri (Demo)", value: MOCK_ADMIN_STATS.totalCustomers, to: "/yonetim/musteriler" },
    { label: "Bekleyen Sipariş (Demo)", value: MOCK_ADMIN_STATS.pendingOrders, to: "/yonetim/siparisler" },
    { label: "Aktif Web Projesi (Demo)", value: MOCK_ADMIN_STATS.activeProjects, to: "/yonetim/projeler" },
    { label: "Açık Destek Talebi (Demo)", value: MOCK_ADMIN_STATS.openTickets, to: "/yonetim/destek-talepleri" },
    { label: "WhatsApp Eşleşme Bekleyen", value: MOCK_ADMIN_STATS.whatsappWaiting, to: "/yonetim/whatsapp-talepleri" },
    { label: "Bugünkü Randevu (Demo)", value: MOCK_ADMIN_STATS.todayAppointments, to: "/yonetim/randevular" },
  ];

  return (
    <div className="space-y-6">
      <DemoBanner area="Yönetici Paneli" />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Son Destek Talepleri (Demo)" />
          <CardBody>
            <Table
              rowKey={(r) => r.ticketCode}
              data={MOCK_SUPPORT_TICKETS}
              columns={[
                { key: "code", header: "Talep", render: (r) => <span className="font-mono whitespace-nowrap">{r.ticketCode}</span> },
                { key: "cust", header: "Müşteri", render: (r) => <span className="font-mono whitespace-nowrap">{r.customerCode}</span> },
                { key: "src", header: "Kaynak", render: (r) => r.source },
                { key: "st", header: "Durum", render: (r) => <Badge variant="brand">{r.status}</Badge> },
              ]}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Güvenlik ve İşlem Kayıtları (Demo)" />
          <CardBody>
            <Table
              rowKey={(r) => r.id}
              data={MOCK_AUDIT_LOGS}
              columns={[
                { key: "act", header: "İşlem", render: (r) => <span className="font-mono">{r.action}</span> },
                { key: "tgt", header: "Hedef", render: (r) => r.target },
                { key: "dt", header: "Zaman (TSİ)", render: (r) => formatDateTimeIstanbul(r.createdAtUtc) },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
