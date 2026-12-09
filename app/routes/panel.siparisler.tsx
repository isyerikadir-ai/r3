import { Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState, Table } from "~/components/ui";
import { ORDER_MATCH_STATUS_LABELS, ORDER_STATUS_LABELS } from "~/lib/domainLabels";
import { formatCurrencyTry, formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requireCustomerContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { getCustomerOrders } from "~/server/repositories/orderRepository";

export function meta() {
  return buildPageMeta({
    title: "Müşteri Paneli · Siparişlerim",
    description: "POK müşteri siparişleri ve Shopier ödeme doğrulama durumları.",
    path: "/panel/siparisler",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireCustomerContext(request);
  const { db } = getLocalDatabase();
  const orders = await getCustomerOrders(db, ctx.customer!.id);
  return { orders, customerCode: ctx.customer!.customerCode };
}

function statusVariant(status: string): "success" | "warning" | "danger" | "info" | "neutral" | "brand" {
  if (status === "paid") return "success";
  if (status === "pending_payment" || status === "awaiting_verification") return "brand";
  if (status === "review_required" || status === "refund_pending") return "warning";
  if (status === "payment_failed" || status === "cancelled" || status === "refunded") return "danger";
  return "neutral";
}

export default function PanelSiparislerPage() {
  const { orders, customerCode } = useLoaderData<typeof loader>();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">Siparişlerim</h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Müşteri No <span className="font-mono text-[var(--color-primary)]">{customerCode}</span>{" "}
            hesabınıza bağlı tüm siparişler ve sunucu doğrulama durumları.
          </p>
        </div>
        <Link
          to="/panel/ek-hizmetler"
          className="inline-flex items-center px-4 py-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-sm font-semibold hover:brightness-95"
        >
          Yeni Hizmet Siparişi Oluştur
        </Link>
      </div>

      <Alert variant="info" title="Ödeme Doğrulama Kuralı">
        Shopier üzerinden ödeme tamamlandıktan sonra siparişiniz sunucularımız tarafından Shopier
        imza ve REST API kontrolü ile doğrulanır; ödeme kanıtlanmadan hizmet hakları tanımlanmaz.
      </Alert>

      <Card>
        <CardHeader title={`Sipariş Geçmişi (${orders.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={orders}
            emptyFallback={
              <EmptyState
                title="Henüz siparişiniz bulunmuyor"
                description="Paketler veya Ek Hizmet Satın Al ekranından ilk siparişinizi oluşturabilirsiniz."
              />
            }
            columns={[
              {
                key: "code",
                header: "Sipariş No",
                render: (r) => (
                  <Link
                    to={`/panel/siparisler/${r.id}`}
                    className="font-mono font-semibold text-[var(--color-primary)] hover:underline"
                  >
                    {r.orderCode}
                  </Link>
                ),
              },
              { key: "service", header: "Hizmet", render: (r) => r.primaryServiceName },
              {
                key: "date",
                header: "Tarih (TSİ)",
                render: (r) => (
                  <span className="text-xs whitespace-nowrap">
                    {formatDateTimeIstanbul(new Date(r.createdAt).toISOString())}
                  </span>
                ),
              },
              {
                key: "amount",
                header: "Tutar",
                render: (r) => formatCurrencyTry(r.totalAmountKurus),
              },
              {
                key: "status",
                header: "Ödeme Durumu",
                render: (r) => (
                  <Badge variant={statusVariant(r.status)}>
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
                key: "action",
                header: "Detay",
                render: (r) => (
                  <Link
                    to={`/panel/siparisler/${r.id}`}
                    className="text-xs font-semibold text-[var(--color-primary)] hover:underline whitespace-nowrap"
                  >
                    İncele →
                  </Link>
                ),
              },
            ]}
          />
        </CardBody>
      </Card>
    </div>
  );
}
