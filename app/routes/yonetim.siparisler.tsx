import { Form, Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { Alert, Badge, Button, Card, CardBody, CardHeader, EmptyState, Select, Table } from "~/components/ui";
import { ORDER_MATCH_STATUS_LABELS, ORDER_STATUS_LABELS } from "~/lib/domainLabels";
import { formatCurrencyTry, formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { listOrdersAndShopierQueueForAdmin } from "~/server/repositories/orderRepository";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · Siparişler",
    description: "POK müşteri siparişleri ve Shopier eşleştirme durumları.",
    path: "/yonetim/siparisler",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requirePermission(request, "manage_orders");
  const url = new URL(request.url);
  const statusFilter = url.searchParams.get("status") ?? "all";

  const { db } = getLocalDatabase();
  const data = await listOrdersAndShopierQueueForAdmin(db);
  const filtered =
    statusFilter === "all"
      ? data.orders
      : data.orders.filter((o) => o.status === statusFilter);

  const reviewCount = data.orders.filter((o) => o.status === "review_required").length;
  return { orders: filtered, totalAll: data.orders.length, reviewCount, statusFilter };
}

export default function YonetimSiparislerPage() {
  const { orders, totalAll, reviewCount, statusFilter } = useLoaderData<typeof loader>();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">POK Siparişleri</h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Gerçek veritabanı sipariş kayıtları. Shopier bildirimleri ve manuel inceleme işlemleri
            için Shopier Ödemeleri ekranını kullanın.
          </p>
        </div>
        <Link
          to="/yonetim/shopier-odemeleri"
          className="inline-flex items-center px-4 py-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-sm font-semibold hover:brightness-95"
        >
          Shopier İnceleme Kuyruğu ({reviewCount})
        </Link>
      </div>

      {reviewCount > 0 && (
        <Alert variant="warning" title={`${reviewCount} Sipariş Yönetici İncelemesi Bekliyor`}>
          Belirsiz eşleşme veya tutar/not uyumsuzluğu bulunan siparişler otomatik onaylanmamıştır.{" "}
          <Link to="/yonetim/shopier-odemeleri" className="underline font-semibold">
            Shopier Ödemeleri ekranından inceleyin
          </Link>
          .
        </Alert>
      )}

      <Card>
        <CardBody>
          <Form method="get" className="flex flex-wrap items-end gap-4">
            <div className="w-64">
              <Select
                id="status"
                name="status"
                label="Sipariş Durumu"
                defaultValue={statusFilter}
                options={[
                  { value: "all", label: `Tümü (${totalAll})` },
                  { value: "review_required", label: "İnceleme Gerekli" },
                  { value: "pending_payment", label: "Ödeme Bekleniyor" },
                  { value: "awaiting_verification", label: "Doğrulama Bekleniyor" },
                  { value: "paid", label: "Ödendi" },
                  { value: "refund_pending", label: "İade Beklemede" },
                  { value: "partially_refunded", label: "Kısmi İade" },
                  { value: "refunded", label: "İade Edildi" },
                  { value: "cancelled", label: "İptal" },
                ]}
              />
            </div>
            <Button type="submit" variant="primary">
              Filtrele
            </Button>
          </Form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Sipariş Listesi (${orders.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={orders}
            emptyFallback={
              <EmptyState
                title="Henüz sipariş kaydı yok"
                description="Müşteriler paket satın alma adımını başlattığında gerçek sipariş kayıtları burada listelenir."
              />
            }
            columns={[
              {
                key: "code",
                header: "Sipariş No",
                render: (r) => <span className="font-mono text-[var(--color-primary)]">{r.orderCode}</span>,
              },
              { key: "cust", header: "Müşteri No", render: (r) => <span className="font-mono">{r.customerCode}</span> },
              { key: "srv", header: "Hizmet", render: (r) => r.serviceName },
              { key: "amt", header: "Tutar", render: (r) => formatCurrencyTry(r.totalAmountKurus) },
              {
                key: "st",
                header: "Durum",
                render: (r) => (
                  <Badge
                    variant={
                      r.status === "paid"
                        ? "success"
                        : r.status === "review_required" || r.status === "refund_pending"
                          ? "warning"
                          : r.status === "cancelled" || r.status === "refunded"
                            ? "danger"
                            : "brand"
                    }
                  >
                    {ORDER_STATUS_LABELS[r.status] ?? r.status}
                  </Badge>
                ),
              },
              {
                key: "match",
                header: "Eşleştirme",
                render: (r) => (
                  <span className="text-xs text-[var(--color-text-muted)]">
                    {ORDER_MATCH_STATUS_LABELS[r.matchStatus] ?? r.matchStatus}
                  </span>
                ),
              },
              {
                key: "sid",
                header: "Shopier ID",
                render: (r) => <span className="font-mono text-xs">{r.shopierOrderId ?? "—"}</span>,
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
