import { CheckCircle2, ExternalLink, XCircle } from "lucide-react";
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";
import { Alert, Badge, Button, Card, CardBody, CardHeader, Table } from "~/components/ui";
import {
  ORDER_MATCH_STATUS_LABELS,
  ORDER_STATUS_EXPLANATIONS,
  ORDER_STATUS_LABELS,
} from "~/lib/domainLabels";
import { formatCurrencyTry, formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requireCustomerContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import {
  cancelOrderByCustomer,
  getCustomerOrderDetail,
  recordBrowserCheckoutReturn,
  startCheckoutOnExistingOrder,
} from "~/server/repositories/orderRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta({ params }: { params: { orderId?: string } }) {
  return buildPageMeta({
    title: "Müşteri Paneli · Sipariş Detayı",
    description: "POK sipariş kapsam snapshotı ve Shopier ödeme doğrulama durumu.",
    path: `/panel/siparisler/${params.orderId ?? ""}`,
    noIndex: true,
  });
}

export async function loader({ request, params }: LoaderFunctionArgs) {
  const ctx = await requireCustomerContext(request);
  const { db } = getLocalDatabase();
  const orderId = params.orderId;
  if (!orderId) {
    throw new Response("Sipariş bulunamadı.", { status: 404 });
  }

  const url = new URL(request.url);
  const returnSignal = url.searchParams.get("odeme") || url.searchParams.get("status");
  if (returnSignal) {
    await recordBrowserCheckoutReturn(db, {
      orderId,
      customerId: ctx.customer!.id,
      claimedStatus: returnSignal,
      request,
    });
  }

  const detail = await getCustomerOrderDetail(db, orderId, ctx.customer!.id);
  if (!detail) {
    throw new Response("Sipariş kaydı bulunamadı veya erişim yetkiniz yok.", { status: 404 });
  }

  return {
    detail,
    browserReturned: Boolean(returnSignal),
  };
}

export async function action({ request, params }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }
  const ctx = await requireCustomerContext(request);
  const orderId = params.orderId;
  if (!orderId) return { error: "Geçersiz sipariş." };

  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const { db } = getLocalDatabase();

  try {
    if (intent === "start-checkout") {
      const res = await startCheckoutOnExistingOrder(db, {
        orderId,
        customerId: ctx.customer!.id,
        request,
      });
      return {
        ok: `Shopier ödeme adımı başlatıldı. Ödeme sırasında Sipariş Notu alanına '${res.orderCode}' kodunu yazmayı unutmayın.`,
        checkoutUrl: res.checkoutUrl,
      };
    }

    if (intent === "cancel") {
      await cancelOrderByCustomer(db, {
        orderId,
        customerId: ctx.customer!.id,
        request,
      });
      return { ok: "Siparişiniz ödeme alınmadan iptal edildi." };
    }

    return { error: "Geçersiz işlem." };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "İşlem sırasında hata oluştu." };
  }
}

export default function PanelSiparisDetayPage() {
  const { detail, browserReturned } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ ok?: string; error?: string; checkoutUrl?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const { order, items, payments, refunds } = detail;
  const canPay = order.status === "pending_payment" || order.status === "awaiting_verification";
  const checkoutUrl = actionData?.checkoutUrl ?? order.shopierCheckoutUrlUsed;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/panel/siparisler" className="text-xs text-[var(--color-primary)] hover:underline">
            ← Siparişlerime Dön
          </Link>
          <h2 className="text-xl font-bold mt-1 flex flex-wrap items-center gap-2">
            <span>Sipariş</span>
            <span className="font-mono text-[var(--color-primary)]">{order.orderCode}</span>
          </h2>
        </div>
        <Badge
          variant={
            order.status === "paid"
              ? "success"
              : order.status === "review_required" || order.status === "refund_pending"
                ? "warning"
                : order.status === "cancelled" || order.status === "refunded"
                  ? "danger"
                  : "brand"
          }
        >
          {ORDER_STATUS_LABELS[order.status] ?? order.status}
        </Badge>
      </div>

      {actionData?.error && (
        <Alert variant="danger" title="İşlem Başarısız">
          {actionData.error}
        </Alert>
      )}
      {actionData?.ok && (
        <Alert variant="success" title="Bilgilendirme">
          {actionData.ok}
        </Alert>
      )}

      {browserReturned && order.status !== "paid" && (
        <Alert variant="warning" title="Tarayıcı Dönüşü Tek Başına Ödeme Kanıtı Değildir">
          Ödeme sayfasından dönüş yaptınız; ancak siparişiniz henüz Shopier webhook ve sunucu API
          kontrolüyle onaylanmamıştır. Ödemeniz tamamlandıysa kısa süre içinde otomatik güncellenecek
          veya inceleme kuyruğundan doğrulanacaktır.
        </Alert>
      )}

      <Alert
        variant={
          order.status === "paid"
            ? "success"
            : order.status === "review_required"
              ? "warning"
              : "info"
        }
        title={`Durum Açıklaması: ${ORDER_STATUS_LABELS[order.status]}`}
      >
        {ORDER_STATUS_EXPLANATIONS[order.status]}
        {order.reviewReason ? ` (${order.reviewReason})` : ""}
      </Alert>

      {canPay && (
        <Card className="border-[var(--color-primary)]">
          <CardHeader
            title="Shopier Güvenli Ödeme Adımı"
            description="Kart bilgileriniz POK sisteminde alınmaz veya saklanmaz; ödeme Shopier altyapısında gerçekleşir."
          />
          <CardBody className="space-y-4">
            <div className="p-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] space-y-2">
              <div className="text-xs text-[var(--color-text-muted)]">
                Shopier ödeme ekranındaki &quot;Sipariş Notu&quot; alanına mutlaka aşağıdaki referans
                kodunu yazınız:
              </div>
              <div className="text-lg font-mono font-bold text-[var(--color-primary)]">
                {order.orderCode}
              </div>
            </div>

            <div className="flex flex-wrap gap-3 items-center">
              {checkoutUrl ? (
                <a
                  href={checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-sm font-semibold hover:brightness-95"
                >
                  <span>Shopier Ödeme Sayfasına Git</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              ) : (
                <Alert variant="warning" title="Ödeme Bağlantısı Eksik">
                  Bu paket için geçerli Shopier bağlantısı tanımlanmadığından ödeme başlatılamaz.
                </Alert>
              )}

              <Form method="post">
                <input type="hidden" name="intent" value="start-checkout" />
                <Button type="submit" variant="outline" loading={isSubmitting}>
                  Ödeme Adımını Başlattım / Kaydet
                </Button>
              </Form>

              <Form method="post">
                <input type="hidden" name="intent" value="cancel" />
                <Button type="submit" variant="danger" loading={isSubmitting}>
                  Siparişi İptal Et
                </Button>
              </Form>
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Sipariş Özeti" />
          <CardBody className="space-y-2.5 text-sm">
            <div className="flex justify-between gap-4 border-b border-[var(--color-border)] pb-2">
              <span className="text-[var(--color-text-muted)]">Sipariş Numarası</span>
              <span className="font-mono font-semibold text-[var(--color-primary)]">{order.orderCode}</span>
            </div>
            <div className="flex justify-between gap-4 border-b border-[var(--color-border)] pb-2">
              <span className="text-[var(--color-text-muted)]">Müşteri Numarası</span>
              <span className="font-mono">{order.customerCode}</span>
            </div>
            <div className="flex justify-between gap-4 border-b border-[var(--color-border)] pb-2">
              <span className="text-[var(--color-text-muted)]">Sipariş Tarihi (TSİ)</span>
              <span>{formatDateTimeIstanbul(new Date(order.createdAt).toISOString())}</span>
            </div>
            <div className="flex justify-between gap-4 border-b border-[var(--color-border)] pb-2">
              <span className="text-[var(--color-text-muted)]">Toplam Tutar</span>
              <span className="font-bold text-[var(--color-primary)]">
                {formatCurrencyTry(order.totalAmountKurus)}
              </span>
            </div>
            <div className="flex justify-between gap-4 border-b border-[var(--color-border)] pb-2">
              <span className="text-[var(--color-text-muted)]">Eşleştirme Durumu</span>
              <span>{ORDER_MATCH_STATUS_LABELS[order.matchStatus]}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[var(--color-text-muted)]">Shopier Sipariş ID</span>
              <span className="font-mono">{order.shopierOrderId ?? "Henüz doğrulanmadı"}</span>
            </div>
          </CardBody>
        </Card>

        {items.map((item) => (
          <Card key={item.id}>
            <CardHeader
              title="Satın Alma Anındaki Hizmet Kapsamı (Snapshot)"
              description="Paket fiyatları sonradan değişse bile siparişinizdeki kapsam ve tutar sabit kalır."
            />
            <CardBody className="space-y-4">
              <div>
                <div className="font-bold text-base">{item.snapshot?.name ?? "Hizmet Paketi"}</div>
                <p className="text-xs text-[var(--color-text-muted)] mt-1">
                  {item.snapshot?.description}
                </p>
              </div>
              <div className="text-xs text-[var(--color-text-muted)] flex flex-wrap gap-3">
                <span>Birim Fiyat: {formatCurrencyTry(item.unitPriceKurus)}</span>
                {item.scope.pageLimit !== null && item.scope.pageLimit !== undefined && (
                  <span>Sayfa Limiti: {item.scope.pageLimit}</span>
                )}
                {item.scope.revisionLimit !== null && item.scope.revisionLimit !== undefined && (
                  <span>Revizyon Hakkı: {item.scope.revisionLimit}</span>
                )}
                {item.scope.supportMinutes ? (
                  <span>Destek Hakkı: {item.scope.supportMinutes} dk (Tekil Dönem)</span>
                ) : null}
              </div>

              {item.scope.includedFeatures && item.scope.includedFeatures.length > 0 && (
                <ul className="space-y-1 text-xs">
                  {item.scope.includedFeatures.map((f) => (
                    <li key={f} className="flex items-start gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-primary)] shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              )}
              {item.scope.excludedFeatures && item.scope.excludedFeatures.length > 0 && (
                <ul className="space-y-1 text-xs text-[var(--color-text-muted)]">
                  {item.scope.excludedFeatures.map((f) => (
                    <li key={f} className="flex items-start gap-1.5">
                      <XCircle className="w-3.5 h-3.5 text-[#F87171] shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        ))}
      </div>

      {payments.length > 0 && (
        <Card>
          <CardHeader title="Doğrulanmış Ödeme Kayıtları" />
          <CardBody>
            <Table
              rowKey={(p) => p.id}
              data={payments}
              columns={[
                { key: "sid", header: "Shopier ID", render: (p) => <span className="font-mono">{p.shopierOrderId ?? p.providerPaymentId}</span> },
                { key: "amt", header: "Tutar", render: (p) => formatCurrencyTry(p.amountKurus) },
                { key: "meth", header: "Doğrulama", render: (p) => p.verificationMethod },
                { key: "st", header: "Durum", render: (p) => <Badge variant="success">{p.status}</Badge> },
                {
                  key: "dt",
                  header: "Tarih (TSİ)",
                  render: (p) => p.verifiedAt ? formatDateTimeIstanbul(new Date(p.verifiedAt).toISOString()) : "—",
                },
              ]}
            />
          </CardBody>
        </Card>
      )}

      {refunds.length > 0 && (
        <Card>
          <CardHeader title="İade Kayıtları" />
          <CardBody>
            <Table
              rowKey={(r) => r.id}
              data={refunds}
              columns={[
                { key: "rid", header: "Shopier İade ID", render: (r) => <span className="font-mono">{r.shopierRefundId ?? r.id}</span> },
                { key: "amt", header: "İade Tutarı", render: (r) => formatCurrencyTry(r.amountKurus) },
                { key: "st", header: "POK Durumu", render: (r) => <Badge variant={r.status === "completed" ? "danger" : "warning"}>{r.status}</Badge> },
                { key: "ss", header: "Shopier Durumu", render: (r) => r.shopierStatus ?? "—" },
                { key: "rsn", header: "Açıklama", render: (r) => r.reason },
              ]}
            />
          </CardBody>
        </Card>
      )}
    </div>
  );
}
