import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState, Table } from "~/components/ui";
import { formatCurrencyTry, formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { listOrdersAndShopierQueueForAdmin } from "~/server/repositories/orderRepository";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · İptal ve İadeler",
    description: "Shopier iade bildirimleri ve POK sipariş iade durumlarının ayrımı.",
    path: "/yonetim/iptal-iadeler",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requirePermission(request, "manage_orders");
  const { db } = getLocalDatabase();
  const data = await listOrdersAndShopierQueueForAdmin(db);
  return { refunds: data.refunds };
}

export default function YonetimIptalIadelerPage() {
  const { refunds } = useLoaderData<typeof loader>();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text)]">İptal ve İadeler</h2>
        <p className="text-sm text-[var(--color-text-muted)]">
          Shopier <code>refund.requested</code> (bekleyen talep) ile <code>refund.updated</code>{" "}
          (tamamlanan/başarısız iade) olayları sistemde ayrı durumlarda tutulur.
        </p>
      </div>

      <Alert variant="info" title="İade Durum Ayrımı">
        Bekleyen iade talebi siparişi <code>refund_pending</code> durumuna alır; yalnızca Shopier
        tarafından <code>succeeded</code> doğrulanmış iadeler <code>partially_refunded</code> veya{" "}
        <code>refunded</code> olarak kesinleşir.
      </Alert>

      <Card>
        <CardHeader title={`İade Kayıtları (${refunds.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={refunds}
            emptyFallback={
              <EmptyState
                title="Henüz iade kaydı yok"
                description="Shopier üzerinden iade olayı geldiğinde burada takip edilir."
              />
            }
            columns={[
              { key: "rid", header: "Shopier İade ID", render: (r) => <span className="font-mono text-xs">{r.shopierRefundId ?? r.id}</span> },
              { key: "sid", header: "Shopier Sipariş ID", render: (r) => <span className="font-mono text-xs">{r.shopierOrderId ?? "—"}</span> },
              { key: "amt", header: "İade Tutarı", render: (r) => formatCurrencyTry(r.amountKurus) },
              {
                key: "pst",
                header: "POK Durumu",
                render: (r) => (
                  <Badge variant={r.status === "completed" ? "danger" : r.status === "requested" ? "warning" : "neutral"}>
                    {r.status}
                  </Badge>
                ),
              },
              { key: "sst", header: "Shopier Durumu", render: (r) => <span className="font-mono text-xs">{r.shopierStatus ?? "—"}</span> },
              { key: "rsn", header: "Gerekçe", render: (r) => r.reason },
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
