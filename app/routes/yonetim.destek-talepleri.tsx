import { Form, Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  Select,
  Table,
} from "~/components/ui";
import {
  PUBLIC_INQUIRY_STATUS_LABELS,
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
} from "~/lib/domainLabels";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import {
  listPublicInquiriesForStaff,
  listTicketsForStaff,
} from "~/server/repositories/supportRepository";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · Destek Talepleri",
    description: "Müşteri destek talepleri ve ücretsiz ziyaretçi ön talepleri yönetimi.",
    path: "/yonetim/destek-talepleri",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requirePermission(request, "manage_tickets");
  const url = new URL(request.url);
  const search = url.searchParams.get("q") ?? "";
  const status = url.searchParams.get("status") ?? "all";
  const source = url.searchParams.get("source") ?? "all";

  const { db } = getLocalDatabase();
  const [tickets, inquiries] = await Promise.all([
    listTicketsForStaff(db, { search, status, source }),
    listPublicInquiriesForStaff(db),
  ]);

  return {
    tickets,
    inquiries,
    filters: { search, status, source },
  };
}

export default function YonetimDestekTalepleriPage() {
  const { tickets, inquiries, filters } = useLoaderData<typeof loader>();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">Destek Talepleri</h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Kayıtlı müşteri destek talepleri (M-No ile bağlı) ve giriş gerektirmeyen ücretsiz
            ziyaretçi ön talepleri ayrı tablolarda yönetilir.
          </p>
        </div>
        <Link
          to="/yonetim/whatsapp-talepleri"
          className="inline-flex items-center px-4 py-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-sm font-semibold hover:brightness-95"
        >
          WhatsApp &amp; Misafir Talep İşlemleri
        </Link>
      </div>

      <Card>
        <CardBody>
          <Form method="get" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <Input
              id="tk-q"
              name="q"
              label="Ara (Talep No / Konu)"
              defaultValue={filters.search}
              placeholder="T-2026-... veya konu"
            />
            <Select
              id="tk-st"
              name="status"
              label="Durum"
              defaultValue={filters.status}
              options={[
                { value: "all", label: "Tümü" },
                { value: "open", label: "Açık" },
                { value: "in_progress", label: "İşlemde" },
                { value: "waiting_customer", label: "Müşteri Yanıtı Bekleniyor" },
                { value: "waiting_support", label: "Destek Yanıtı Bekleniyor" },
                { value: "resolved", label: "Çözüldü" },
                { value: "closed", label: "Kapatıldı" },
              ]}
            />
            <Select
              id="tk-src"
              name="source"
              label="Kaynak"
              defaultValue={filters.source}
              options={[
                { value: "all", label: "Tümü" },
                { value: "panel", label: "Müşteri Paneli" },
                { value: "whatsapp_manual", label: "WhatsApp (Manuel)" },
              ]}
            />
            <Button type="submit">Filtrele</Button>
          </Form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Müşteri Destek Talepleri (${tickets.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={tickets}
            emptyFallback={
              <EmptyState
                title="Eşleşen müşteri destek talebi yok"
                description="Filtreleri sıfırlayın veya yeni talep oluşmasını bekleyin."
              />
            }
            columns={[
              {
                key: "code",
                header: "Talep No",
                render: (r) => (
                  <Link
                    to={`/yonetim/destek-talepleri/${r.id}`}
                    className="font-mono font-semibold text-[var(--color-primary)] hover:underline"
                  >
                    {r.ticketCode}
                  </Link>
                ),
              },
              {
                key: "cust",
                header: "Müşteri",
                render: (r) => (
                  <div className="text-xs">
                    <div className="font-mono text-[var(--color-primary)]">{r.customerCode}</div>
                    <div>{r.customerName}</div>
                  </div>
                ),
              },
              { key: "sub", header: "Konu", render: (r) => r.subject },
              {
                key: "src",
                header: "Kaynak",
                render: (r) => (
                  <Badge variant="neutral">
                    {r.source === "whatsapp_manual" ? "WhatsApp (Manuel)" : "Panel"}
                  </Badge>
                ),
              },
              {
                key: "pri",
                header: "Öncelik",
                render: (r) => TICKET_PRIORITY_LABELS[r.priority] ?? r.priority,
              },
              {
                key: "st",
                header: "Durum",
                render: (r) => (
                  <Badge variant={r.status === "resolved" || r.status === "closed" ? "success" : "brand"}>
                    {TICKET_STATUS_LABELS[r.status] ?? r.status}
                  </Badge>
                ),
              },
              {
                key: "dt",
                header: "Güncelleme (TSİ)",
                render: (r) => (
                  <span className="text-xs whitespace-nowrap">
                    {formatDateTimeIstanbul(new Date(r.updatedAt).toISOString())}
                  </span>
                ),
              },
              {
                key: "act",
                header: "Yönet",
                render: (r) => (
                  <Link
                    to={`/yonetim/destek-talepleri/${r.id}`}
                    className="text-xs font-semibold text-[var(--color-primary)] hover:underline"
                  >
                    Detay →
                  </Link>
                ),
              },
            ]}
          />
        </CardBody>
      </Card>

      <Alert variant="info" title="Ücretsiz Ziyaretçi Talepleri Ayrımı">
        Aşağıdaki kayıtlar giriş gerektirmeyen iletişim/ön destek formundan gelmiştir. Bunlar
        otomatik destek dakikası veya müşteri hakkı oluşturmaz; gerekirse doğrulanan müşteriyle
        manuel eşleştirilir.
      </Alert>

      <Card>
        <CardHeader
          title={`Ücretsiz Ziyaretçi Ön Talepleri (${inquiries.length})`}
          action={
            <Link to="/yonetim/whatsapp-talepleri" className="text-xs text-[var(--color-primary)] hover:underline">
              Yanıtla / Müşteriyle Eşleştir →
            </Link>
          }
        />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={inquiries}
            emptyFallback={
              <EmptyState
                title="Henüz misafir destek kaydı yok"
                description="/iletisim sayfasından gönderilen ücretsiz ön talepler burada görünür."
              />
            }
            columns={[
              { key: "code", header: "Kayıt No", render: (r) => <span className="font-mono">{r.inquiryCode}</span> },
              {
                key: "who",
                header: "Gönderen",
                render: (r) => (
                  <div className="text-xs">
                    <div className="font-semibold">{r.fullName}</div>
                    <div className="text-[var(--color-text-muted)]">{r.email}</div>
                  </div>
                ),
              },
              { key: "cat", header: "Kategori", render: (r) => TICKET_CATEGORY_LABELS[r.category] ?? r.category },
              { key: "sub", header: "Konu", render: (r) => r.subject },
              {
                key: "st",
                header: "Durum",
                render: (r) => (
                  <Badge variant={r.status === "resolved" ? "success" : "warning"}>
                    {PUBLIC_INQUIRY_STATUS_LABELS[r.status] ?? r.status}
                  </Badge>
                ),
              },
              {
                key: "dt",
                header: "Tarih (TSİ)",
                render: (r) => (
                  <span className="text-xs whitespace-nowrap">
                    {formatDateTimeIstanbul(new Date(r.createdAt).toISOString())}
                  </span>
                ),
              },
            ]}
          />
        </CardBody>
      </Card>
    </div>
  );
}
