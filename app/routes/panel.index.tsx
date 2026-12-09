import { Link } from "react-router";
import { Calendar, Clock, CreditCard, Globe, Headphones, ShoppingBag } from "lucide-react";
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  DemoBanner,
  Table,
} from "~/components/ui";
import {
  MOCK_CUSTOMER_ORDERS,
  MOCK_CUSTOMER_PROFILE,
  MOCK_CUSTOMER_PROJECTS,
  MOCK_SUPPORT_TICKETS,
} from "~/data/mock/pokData";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Müşteri Paneli — Genel Bakış",
    description: "POK müşteri paneli genel bakış ekranı.",
    path: "/panel",
    noIndex: true,
  });
}

export default function PanelOverviewPage() {
  const usedPct = Math.round(
    (MOCK_CUSTOMER_PROFILE.usedMinutes / MOCK_CUSTOMER_PROFILE.totalMinutes) * 100,
  );

  return (
    <div className="space-y-6">
      <DemoBanner area="Müşteri Paneli" />

      {/* Üst Özet Kartları */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs text-[var(--color-text-muted)]">Müşteri Numarası</div>
            <div className="text-2xl font-mono font-bold text-[var(--color-primary)]">
              {MOCK_CUSTOMER_PROFILE.customerCode}
            </div>
            <div className="text-xs text-[var(--color-text-muted)]">{MOCK_CUSTOMER_PROFILE.fullName}</div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
              <span>Aylık Destek Süresi</span>
              <Clock className="w-4 h-4 text-[var(--color-primary)]" />
            </div>
            <div className="text-2xl font-bold">
              {MOCK_CUSTOMER_PROFILE.remainingMinutes} dk{" "}
              <span className="text-xs font-normal text-[var(--color-text-muted)]">
                / {MOCK_CUSTOMER_PROFILE.totalMinutes} dk kaldı
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[var(--color-surface-elevated)] overflow-hidden">
              <div
                className="h-full bg-[var(--color-primary)]"
                style={{ width: `${100 - usedPct}%` }}
                aria-label="Kalan destek süresi oranı"
              />
            </div>
            <div className="text-[11px] text-[var(--color-text-muted)]">
              Kullanılan: {MOCK_CUSTOMER_PROFILE.usedMinutes} dk (Demo)
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
              <span>Yaklaşan Randevu (TSİ)</span>
              <Calendar className="w-4 h-4 text-[var(--color-primary)]" />
            </div>
            <div className="text-sm font-semibold">
              {formatDateTimeIstanbul(MOCK_CUSTOMER_PROFILE.nextAppointmentUtc)}
            </div>
            <div className="text-xs text-[var(--color-text-muted)]">AnyDesk · 30 dk (Örnek)</div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
              <span>Son Ödeme Bilgisi</span>
              <CreditCard className="w-4 h-4 text-[var(--color-primary)]" />
            </div>
            <div className="text-sm font-semibold">Shopier (Demo)</div>
            <div className="text-xs text-[var(--color-text-muted)]">
              {MOCK_CUSTOMER_PROFILE.lastPaymentSummary}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Aktif Hizmetler & Hızlı İşlemler */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Son Siparişler ve Web Tasarım Projeleri (Demo)"
            action={
              <Link to="/panel/siparisler" className="text-xs font-medium text-[var(--color-primary)] hover:underline">
                Tümünü gör →
              </Link>
            }
          />
          <CardBody>
            <Table
              rowKey={(r) => r.orderCode}
              data={MOCK_CUSTOMER_ORDERS}
              columns={[
                { key: "code", header: "Sipariş No", render: (r) => <span className="font-mono whitespace-nowrap">{r.orderCode}</span> },
                { key: "name", header: "Hizmet", render: (r) => r.productName },
                { key: "pay", header: "Ödeme", render: (r) => <Badge variant="warning">{r.paymentStatus}</Badge> },
                { key: "ful", header: "Durum", render: (r) => r.fulfillmentStatus },
              ]}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Hızlı Erişim" />
          <CardBody className="space-y-2.5 text-sm">
            <Link
              to="/panel/projeler/yeni-talep"
              className="flex items-center gap-2.5 p-3 rounded-lg border border-[var(--color-border)] hover:border-[var(--color-primary)] bg-[var(--color-surface-elevated)]"
            >
              <Globe className="w-4 h-4 text-[var(--color-primary)]" />
              <span>Yeni Web Tasarım Briefi</span>
            </Link>
            <Link
              to="/panel/destek/yeni"
              className="flex items-center gap-2.5 p-3 rounded-lg border border-[var(--color-border)] hover:border-[var(--color-primary)] bg-[var(--color-surface-elevated)]"
            >
              <Headphones className="w-4 h-4 text-[var(--color-primary)]" />
              <span>Yeni Destek Talebi Aç</span>
            </Link>
            <Link
              to="/panel/randevular"
              className="flex items-center gap-2.5 p-3 rounded-lg border border-[var(--color-border)] hover:border-[var(--color-primary)] bg-[var(--color-surface-elevated)]"
            >
              <Calendar className="w-4 h-4 text-[var(--color-primary)]" />
              <span>Randevu Takvimini Gör</span>
            </Link>
            <Link
              to="/panel/ek-hizmetler"
              className="flex items-center gap-2.5 p-3 rounded-lg border border-[var(--color-border)] hover:border-[var(--color-primary)] bg-[var(--color-surface-elevated)]"
            >
              <ShoppingBag className="w-4 h-4 text-[var(--color-primary)]" />
              <span>Ek Hizmet / Süre İncele</span>
            </Link>
          </CardBody>
        </Card>
      </div>

      {/* Açık Talepler & Projeler */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Devam Eden Web Projeleri (Demo)" />
          <CardBody>
            <Table
              rowKey={(r) => r.projectCode}
              data={MOCK_CUSTOMER_PROJECTS}
              columns={[
                { key: "code", header: "Proje", render: (r) => <span className="font-mono">{r.projectCode}</span> },
                { key: "title", header: "Başlık", render: (r) => r.title },
                { key: "status", header: "Aşama", render: (r) => <Badge variant="info">{r.status}</Badge> },
              ]}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Açık Destek Talepleri (Demo)" />
          <CardBody>
            <Table
              rowKey={(r) => r.ticketCode}
              data={MOCK_SUPPORT_TICKETS}
              columns={[
                { key: "code", header: "Talep No", render: (r) => <span className="font-mono">{r.ticketCode}</span> },
                { key: "sub", header: "Konu", render: (r) => r.subject },
                { key: "src", header: "Kanal", render: (r) => r.source },
                { key: "st", header: "Durum", render: (r) => <Badge variant="brand">{r.status}</Badge> },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
