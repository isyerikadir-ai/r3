import { desc, eq } from "drizzle-orm";
import { Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState, Table } from "~/components/ui";
import { formatCurrencyTry, formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requireCustomerContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { orders, payments, refunds } from "~/server/db/schema";

export function meta() {
  return buildPageMeta({
    title: "Müşteri Paneli · Ödeme Geçmişim",
    description: "Sunucu tarafından doğrulanmış ödeme ve iade kayıtlarınız.",
    path: "/panel/odemeler",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireCustomerContext(request);
  const { db } = getLocalDatabase();

  const custOrders = await db
    .select()
    .from(orders)
    .where(eq(orders.customerId, ctx.customer!.id))
    .orderBy(desc(orders.createdAt));

  const orderMap = new Map(custOrders.map((o) => [o.id, o]));
  const allPayments = await db.select().from(payments).orderBy(desc(payments.verifiedAt));
  const ownPayments = allPayments
    .filter((p) => p.pokOrderId && orderMap.has(p.pokOrderId))
    .map((p) => ({
      ...p,
      orderCode: orderMap.get(p.pokOrderId!)?.orderCode ?? "-",
    }));

  const allRefunds = await db.select().from(refunds).orderBy(desc(refunds.createdAt));
  const ownRefunds = allRefunds
    .filter((r) => r.pokOrderId && orderMap.has(r.pokOrderId))
    .map((r) => ({
      ...r,
      orderCode: orderMap.get(r.pokOrderId!)?.orderCode ?? "-",
    }));

  return { ownPayments, ownRefunds };
}

export default function PanelOdemelerPage() {
  const { ownPayments, ownRefunds } = useLoaderData<typeof loader>();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text)]">Ödeme Geçmişim</h2>
        <p className="text-sm text-[var(--color-text-muted)]">
          Yalnızca Shopier üzerinden sunucu doğrulaması tamamlanmış tahsilat ve iade kayıtları listelenir.
        </p>
      </div>

      <Alert variant="info" title="Kart Güvenliği">
        POK.COM.TR ödeme kartı numarası veya CVV bilginizi kesinlikle toplamaz ve saklamaz.
      </Alert>

      <Card>
        <CardHeader title={`Doğrulanmış Ödemeler (${ownPayments.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={ownPayments}
            emptyFallback={
              <EmptyState
                title="Henüz doğrulanmış ödeme kaydı yok"
                description="Siparişinizi oluşturup Shopier ödemesini tamamladığınızda doğrulanmış ödeme kaydı burada yer alır."
              />
            }
            columns={[
              {
                key: "ord",
                header: "Sipariş No",
                render: (r) => (
                  <Link
                    to={`/panel/siparisler/${r.pokOrderId}`}
                    className="font-mono text-[var(--color-primary)] hover:underline"
                  >
                    {r.orderCode}
                  </Link>
                ),
              },
              { key: "sid", header: "Shopier ID", render: (r) => <span className="font-mono">{r.shopierOrderId ?? r.providerPaymentId}</span> },
              { key: "amt", header: "Tutar", render: (r) => formatCurrencyTry(r.amountKurus) },
              { key: "st", header: "Durum", render: (r) => <Badge variant="success">{r.status}</Badge> },
              {
                key: "dt",
                header: "Doğrulama (TSİ)",
                render: (r) => r.verifiedAt ? formatDateTimeIstanbul(new Date(r.verifiedAt).toISOString()) : "—",
              },
            ]}
          />
        </CardBody>
      </Card>

      {ownRefunds.length > 0 && (
        <Card>
          <CardHeader title={`İade Kayıtları (${ownRefunds.length})`} />
          <CardBody>
            <Table
              rowKey={(r) => r.id}
              data={ownRefunds}
              columns={[
                { key: "ord", header: "Sipariş No", render: (r) => <span className="font-mono">{r.orderCode}</span> },
                { key: "rid", header: "Shopier İade ID", render: (r) => <span className="font-mono">{r.shopierRefundId ?? r.id}</span> },
                { key: "amt", header: "İade Tutarı", render: (r) => formatCurrencyTry(r.amountKurus) },
                { key: "st", header: "Durum", render: (r) => <Badge variant={r.status === "completed" ? "danger" : "warning"}>{r.status}</Badge> },
                { key: "rsn", header: "Açıklama", render: (r) => r.reason },
              ]}
            />
          </CardBody>
        </Card>
      )}
    </div>
  );
}
