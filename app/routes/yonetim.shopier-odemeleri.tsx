import { useRef, useState } from "react";
import { eq } from "drizzle-orm";
import {
  Form,
  useActionData,
  useLoaderData,
  useNavigation,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  Modal,
  Select,
  Table,
  Textarea,
} from "~/components/ui";
import { ORDER_STATUS_LABELS } from "~/lib/domainLabels";
import { formatCurrencyTry, formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { serviceProducts } from "~/server/db/schema";
import {
  adminRequeryShopierOrder,
  adminVerifyAndLinkOrderManual,
  listOrdersAndShopierQueueForAdmin,
} from "~/server/repositories/orderRepository";
import { assertSameOrigin, recordAuditLog } from "~/server/services/security";
import {
  getShopierApiClient,
  getShopierConfig,
  sanitizeShopierCheckoutUrl,
  type ShopierConnectionCheckResult,
  type ShopierOrderRecord,
} from "~/server/services/shopier";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · Shopier Ödemeleri ve İnceleme",
    description: "Shopier webhook kuyruğu, API doğrulama sorgusu ve manuel sipariş eşleştirme.",
    path: "/yonetim/shopier-odemeleri",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requirePermission(request, "manage_orders");
  const { db } = getLocalDatabase();
  const [queue, shopierConfig, activeProducts] = await Promise.all([
    listOrdersAndShopierQueueForAdmin(db),
    Promise.resolve(getShopierConfig()),
    db.select().from(serviceProducts).where(eq(serviceProducts.isActive, true)),
  ]);

  const linkableOrders = queue.orders.filter(
    (o) => o.status !== "paid" && o.status !== "cancelled" && o.status !== "refunded",
  );
  const configuredProducts = activeProducts.filter(
    (p) =>
      Boolean(p.shopierProductRef?.trim()) &&
      Boolean(sanitizeShopierCheckoutUrl(p.shopierCheckoutUrl)) &&
      p.priceKurus !== null &&
      p.priceKurus > 0,
  );

  const packageChecklist = activeProducts.map((p) => {
    const validCheckoutUrl = sanitizeShopierCheckoutUrl(p.shopierCheckoutUrl);
    const hasProductRef = Boolean(p.shopierProductRef?.trim());
    const hasValidPrice = p.priceKurus !== null && p.priceKurus > 0;
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      isActive: p.isActive,
      shopierProductRef: p.shopierProductRef?.trim() || null,
      shopierCheckoutUrl: validCheckoutUrl,
      priceKurus: p.priceKurus,
      currency: "TRY",
      fieldsConfigured: hasProductRef && Boolean(validCheckoutUrl) && hasValidPrice,
    };
  });

  return {
    ...queue,
    linkableOrders,
    shopierConfig,
    packageReadiness: {
      activeCount: activeProducts.length,
      configuredCount: configuredProducts.length,
    },
    packageChecklist,
  };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }
  const actor = await requirePermission(request, "manage_orders");
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const { db } = getLocalDatabase();

  try {
    if (intent === "test-connection") {
      const conn = await getShopierApiClient().checkConnectionReadOnly();
      await recordAuditLog(db, {
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        action: "ADMIN_SHOPIER_CONNECTION_CHECKED",
        targetType: "shopier_api",
        targetId: "v1",
        outcome: conn.ok ? "success" : "failed",
        description: conn.message,
        request,
      });
      return conn.ok
        ? { ok: conn.message, connectionStatus: conn }
        : { error: conn.message, connectionStatus: conn };
    }

    if (intent === "list-recent-shopier") {
      const client = getShopierApiClient();
      if (!client.isConfigured()) {
        return { error: "SHOPIER_PAT tanımlı olmadığı için Shopier siparişleri listelenemedi." };
      }
      const recentOrders = await client.listOrders({ limit: 10 });
      await recordAuditLog(db, {
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        action: "ADMIN_SHOPIER_RECENT_ORDERS_LISTED",
        targetType: "shopier_api",
        targetId: "orders",
        description: `Shopier API üzerinden son ${recentOrders.length} sipariş sorgulandı.`,
        request,
      });
      return {
        ok: `Shopier REST API üzerinden ${recentOrders.length} güncel sipariş kaydı alındı.`,
        recentShopierOrders: recentOrders,
      };
    }

    if (intent === "requery") {
      const shopierOrderId = String(formData.get("shopierOrderId") || "").trim();
      if (!shopierOrderId) return { error: "Shopier sipariş ID gereklidir." };
      const fetched = await adminRequeryShopierOrder(db, {
        shopierOrderId,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return {
        ok: `Shopier #${fetched.id} REST API üzerinden sorgulandı (paymentStatus: ${fetched.paymentStatus}).`,
        inspectedOrder: fetched,
      };
    }

    if (intent === "manual-verify") {
      const targetPokOrderId = String(formData.get("targetPokOrderId") || "").trim();
      const shopierOrderId = String(formData.get("shopierOrderId") || "").trim();
      const evidenceRef = String(formData.get("evidenceRef") || "").trim();
      const reason = String(formData.get("reason") || "").trim();
      const webhookEventId = String(formData.get("webhookEventId") || "").trim() || null;

      const linked = await adminVerifyAndLinkOrderManual(db, {
        targetPokOrderId,
        shopierOrderId,
        evidenceRef,
        reason,
        webhookEventId,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return {
        ok: `${linked.orderCode} <-> Shopier #${linked.shopierOrderId} doğrulandı, ödendi olarak işaretlendi ve hizmet hakları tanımlandı.`,
      };
    }

    return { error: "Geçersiz işlem." };
  } catch (err) {
    if (err instanceof Response) throw err;
    return { error: err instanceof Error ? err.message : "Shopier işlemi başarısız." };
  }
}

export default function YonetimShopierOdemeleriPage() {
  const { orders, linkableOrders, webhooks, payments, shopierConfig, packageReadiness, packageChecklist } =
    useLoaderData<typeof loader>();
  const actionData = useActionData<{
    ok?: string;
    error?: string;
    inspectedOrder?: ShopierOrderRecord;
    recentShopierOrders?: ShopierOrderRecord[];
    connectionStatus?: ShopierConnectionCheckResult;
  }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const manualFormRef = useRef<HTMLFormElement>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const reviewWebhooks = webhooks.filter((w) => w.processingStatus === "review_required");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">
            Shopier Ödemeleri ve Sipariş İncelemesi
          </h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Belirsiz eşleşme, tutar uyuşmazlığı veya eksik sipariş notu olan Shopier bildirimleri
            otomatik onaylanmaz; buradan REST API doğrulamasıyla incelenir.
          </p>
        </div>
        <div className="flex gap-2">
          <Badge variant={shopierConfig.patConfigured ? "success" : "warning"}>
            PAT: {shopierConfig.patConfigured ? "Yapılandırılmış" : "Eksik"}
          </Badge>
          <Badge variant={shopierConfig.webhookTokenConfigured ? "success" : "warning"}>
            Webhook Sırrı: {shopierConfig.webhookTokenConfigured ? "Yapılandırılmış" : "Eksik"}
          </Badge>
        </div>
      </div>

      {!shopierConfig.patConfigured && (
        <Alert variant="warning" title="Shopier PAT Ortam Anahtarı Tanımlı Değil">
          <code>SHOPIER_PAT</code> ortam değişkeni (yerel <code>.env.local</code> veya Workers
          Secret) tanımlanmadan canlı Shopier REST API doğrulaması yapılamaz; sistem sahte onay vermez.
        </Alert>
      )}

      <Card>
        <CardHeader
          title="Shopier API Bağlantı ve Senkronizasyon Kontrolleri"
          description="Yalnızca salt-okunur GET uçlarını çağırır; token değerleri hiçbir zaman tarayıcıya veya loglara gönderilmez."
        />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap gap-3 items-center">
            <Form method="post">
              <input type="hidden" name="intent" value="test-connection" />
              <Button type="submit" variant="secondary" loading={isSubmitting}>
                Shopier API Bağlantısını Test Et
              </Button>
            </Form>
            <Form method="post">
              <input type="hidden" name="intent" value="list-recent-shopier" />
              <Button type="submit" variant="outline" loading={isSubmitting}>
                Son Shopier Siparişlerini Listele
              </Button>
            </Form>
            <Badge variant={reviewWebhooks.length > 0 ? "warning" : "neutral"}>
              İnceleme Bekleyen Bildirim: {reviewWebhooks.length}
            </Badge>
            <Badge variant={linkableOrders.length > 0 ? "brand" : "neutral"}>
              Eşleşmemiş Sipariş: {linkableOrders.length}
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
              <div className="text-[var(--color-text-muted)]">1. API Bağlantısı</div>
              <div
                className={`font-semibold mt-1 ${
                  actionData?.connectionStatus?.authOk ? "text-emerald-400" : "text-amber-300"
                }`}
              >
                {actionData?.connectionStatus
                  ? actionData.connectionStatus.authOk
                    ? "Doğrulandı"
                    : "Başarısız"
                  : shopierConfig.patConfigured
                    ? "PAT Tanımlı (Test Ediniz)"
                    : "PAT Eksik"}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
              <div className="text-[var(--color-text-muted)]">2. Sipariş Listesi Okuma</div>
              <div
                className={`font-semibold mt-1 ${
                  actionData?.connectionStatus?.ordersListReady ? "text-emerald-400" : "text-amber-300"
                }`}
              >
                {actionData?.connectionStatus
                  ? actionData.connectionStatus.ordersListReady
                    ? "Okunabiliyor (GET /orders 200)"
                    : `Yetkisiz / Hatalı (${actionData.connectionStatus.ordersStatus ?? "-"})`
                  : "Test Edilmedi"}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
              <div className="text-[var(--color-text-muted)]">3. Ürün API İzni</div>
              <div
                className={`font-semibold mt-1 ${
                  actionData?.connectionStatus?.catalogApiReady ? "text-emerald-400" : "text-amber-300"
                }`}
              >
                {actionData?.connectionStatus
                  ? actionData.connectionStatus.catalogApiReady
                    ? "Açık (200)"
                    : `Yok / Kısıtlı (${actionData.connectionStatus.productsStatus ?? "-"})`
                  : "Kontrol Edilmedi"}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
              <div className="text-[var(--color-text-muted)]">4. Paket Eşleştirmesi</div>
              <div className="font-semibold mt-1 text-amber-300">
                {packageReadiness.configuredCount} / {packageReadiness.activeCount} Alan Girildi (Dış Kontrol Bekliyor)
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
              <div className="text-[var(--color-text-muted)]">5. Tekil Sipariş Endpoint&apos;i</div>
              <div className="font-semibold mt-1 text-amber-300">
                {actionData?.connectionStatus
                  ? actionData.connectionStatus.singleOrderEndpointReady
                    ? "Erişildi (Gerçek POK Test Siparişi)"
                    : "Bekliyor (Gerçek POK Test Siparişi Yok)"
                  : "Bekliyor (Test Ediniz)"}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
              <div className="text-[var(--color-text-muted)]">6. POK Sipariş Eşleştirmesi</div>
              <div className="font-semibold mt-1 text-amber-300">
                {actionData?.connectionStatus?.pokOrderMatchingVerified
                  ? "Doğrulandı"
                  : "Yapılmadı (ORD-... Not Aktarımı Bekliyor)"}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
              <div className="text-[var(--color-text-muted)]">7. Canlı Checkout Testi</div>
              <div className="font-semibold mt-1 text-amber-300">
                {packageReadiness.configuredCount > 0
                  ? "Yapılmadı (URL/ID Girildi, Canlı Test Bekliyor)"
                  : "Yapılmadı (URL/ID Eksik)"}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
              <div className="text-[var(--color-text-muted)]">8. Webhook Kurulumu</div>
              <div className="font-semibold mt-1 text-amber-300">
                {actionData?.connectionStatus &&
                actionData.connectionStatus.webhookCount > 0 &&
                shopierConfig.webhookTokenConfigured
                  ? `Kayıtlı (${actionData.connectionStatus.webhookCount}) — Canlı Teslimat Bekliyor`
                  : "Kurulmadı (Canlı HTTPS Bekleniyor)"}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] sm:col-span-2 lg:col-span-4">
              <div className="text-[var(--color-text-muted)]">9. Gerçek Ödeme Doğrulaması</div>
              <div className="font-semibold mt-1 text-amber-300">
                Doğrulanmadı — Teknik API erişimi ödeme sisteminin canlıda çalıştığı anlamına gelmez; gerçek POK siparişi ile uçtan uca test gereklidir.
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--color-text)]">
                Aktif Paket Shopier Ön Kontrol Listesi ({packageChecklist.length})
              </div>
              <span className="text-[11px] text-[var(--color-text-muted)]">
                Products API 403 nedeniyle Shopier fiyatı, aktiflik, checkout erişimi ve ORD-... not aktarımı manuel/canlı test gerektirir.
              </span>
            </div>
            {packageChecklist.length === 0 ? (
              <p className="text-xs text-[var(--color-text-muted)]">Aktif paket bulunmuyor.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] text-[var(--color-text-muted)]">
                      <th className="py-2 pr-3">Paket</th>
                      <th className="py-2 pr-3">Ürün ID</th>
                      <th className="py-2 pr-3">Checkout URL</th>
                      <th className="py-2 pr-3">POK Fiyatı</th>
                      <th className="py-2 pr-3">Shopier Fiyat / Aktiflik</th>
                      <th className="py-2">Checkout &amp; Not Aktarımı</th>
                    </tr>
                  </thead>
                  <tbody>
                    {packageChecklist.map((pkg) => (
                      <tr key={pkg.id} className="border-b border-[var(--color-border)]/50">
                        <td className="py-2 pr-3 font-medium">{pkg.name}</td>
                        <td className="py-2 pr-3 font-mono">
                          {pkg.shopierProductRef ?? <span className="text-amber-300">Eksik</span>}
                        </td>
                        <td className="py-2 pr-3 font-mono truncate max-w-[180px]">
                          {pkg.shopierCheckoutUrl ?? <span className="text-amber-300">Eksik / Geçersiz</span>}
                        </td>
                        <td className="py-2 pr-3">
                          {pkg.priceKurus ? `${formatCurrencyTry(pkg.priceKurus)} (${pkg.currency})` : "Belirsiz"}
                        </td>
                        <td className="py-2 pr-3 text-amber-300">
                          Manuel Kontrol Gerekli (Products API 403)
                        </td>
                        <td className="py-2 text-amber-300">
                          {pkg.fieldsConfigured
                            ? "Alanlar Girildi · Canlı Test Bekliyor"
                            : "Eksik Yapılandırma"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {actionData?.connectionStatus && (
            <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--color-text)]">
                  Salt-Okunur API Yetenek Durumu
                </span>
                <span className="text-[var(--color-text-muted)]">
                  Son kontrol: {formatDateTimeIstanbul(actionData.connectionStatus.checkedAtIso)}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge variant={actionData.connectionStatus.authOk ? "success" : "danger"}>
                  Kimlik: {actionData.connectionStatus.authOk ? "Başarılı" : "Başarısız"}
                </Badge>
                <Badge variant={actionData.connectionStatus.ordersRead.ok ? "success" : "danger"}>
                  Sipariş Okuma ({actionData.connectionStatus.ordersStatus ?? "-"})
                </Badge>
                <Badge variant={actionData.connectionStatus.webhooksRead.ok ? "success" : "danger"}>
                  Webhook Okuma ({actionData.connectionStatus.webhooksStatus ?? "-"} · Kayıt:{" "}
                  {actionData.connectionStatus.webhookCount})
                </Badge>
                <Badge variant={actionData.connectionStatus.productsRead.ok ? "success" : "danger"}>
                  Ürün Okuma ({actionData.connectionStatus.productsStatus ?? "-"})
                </Badge>
                <Badge variant={actionData.connectionStatus.shopOwnerRead.ok ? "success" : "danger"}>
                  Mağaza Bilgisi ({actionData.connectionStatus.shopOwnerStatus ?? "-"})
                </Badge>
              </div>
            </div>
          )}

          {actionData?.recentShopierOrders && (
            <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
              <div className="text-xs font-semibold text-[var(--color-primary)] mb-2">
                Shopier Son Siparişler ({actionData.recentShopierOrders.length})
              </div>
              {actionData.recentShopierOrders.length === 0 ? (
                <p className="text-xs text-[var(--color-text-muted)]">
                  Shopier mağazasında henüz kayıtlı sipariş bulunmuyor.
                </p>
              ) : (
                <ul className="space-y-1 text-xs">
                  {actionData.recentShopierOrders.map((so) => (
                    <li key={so.id} className="font-mono">
                      #{so.id} · {so.paymentStatus} · {so.totals?.total} {so.currency}
                      {so.note ? ` · Not: ${so.note.slice(0, 60)}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      {actionData?.error && (
        <Alert variant="danger" title="İşlem Başarısız">
          {actionData.error}
        </Alert>
      )}
      {actionData?.ok && (
        <Alert variant="success" title="Tamamlandı">
          {actionData.ok}
        </Alert>
      )}

      {actionData?.inspectedOrder && (
        <Card className="border-[var(--color-primary)]">
          <CardHeader title={`Shopier REST API Yanıtı: #${actionData.inspectedOrder.id}`} />
          <CardBody className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div>
              <div className="text-[var(--color-text-muted)]">Ödeme Durumu</div>
              <div className="font-bold text-[var(--color-primary)] mt-0.5">
                {actionData.inspectedOrder.paymentStatus}
              </div>
            </div>
            <div>
              <div className="text-[var(--color-text-muted)]">Tutar / Para Birimi</div>
              <div className="font-semibold mt-0.5">
                {actionData.inspectedOrder.totals?.total} {actionData.inspectedOrder.currency}
              </div>
            </div>
            <div>
              <div className="text-[var(--color-text-muted)]">Alıcı E-posta</div>
              <div className="mt-0.5">
                {actionData.inspectedOrder.shippingInfo?.email ??
                  actionData.inspectedOrder.billingInfo?.email ??
                  "—"}
              </div>
            </div>
            <div>
              <div className="text-[var(--color-text-muted)]">Sipariş Notu</div>
              <div className="font-mono mt-0.5">{actionData.inspectedOrder.note ?? "Boş"}</div>
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader
            title="Shopier'dan Yeniden Sorgula (REST API)"
            description="Resmî GET /v1/orders/{id} ucuyla ödeme ve tutar durumunu canlı sorgular."
          />
          <CardBody>
            <Form method="post" className="space-y-4">
              <input type="hidden" name="intent" value="requery" />
              <Input
                id="req-sid"
                name="shopierOrderId"
                label="Shopier Sipariş ID"
                required
                placeholder="Örn: 391827461"
              />
              <Button type="submit" variant="outline" loading={isSubmitting}>
                Shopier API&apos;den Sorgula
              </Button>
            </Form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Manuel Ödeme Doğrulama ve Eşleştirme"
            description="Aynı Shopier siparişi yalnızca 1 POK siparişine bağlanabilir; onay öncesi Shopier API'den ödeme teyidi şarttır."
          />
          <CardBody>
            <Form ref={manualFormRef} method="post" className="space-y-3">
              <input type="hidden" name="intent" value="manual-verify" />
              <Select
                id="mv-pok"
                name="targetPokOrderId"
                label="Hedef POK Siparişi"
                options={
                  linkableOrders.length > 0
                    ? linkableOrders.map((o) => ({
                        value: o.id,
                        label: `${o.orderCode} — ${o.customerCode} (${formatCurrencyTry(o.totalAmountKurus)} · ${ORDER_STATUS_LABELS[o.status]})`,
                      }))
                    : [{ value: "", label: "Eşleştirilebilecek bekleyen sipariş yok" }]
                }
              />
              <Input
                id="mv-sid"
                name="shopierOrderId"
                label="Shopier Sipariş ID"
                required
                placeholder="Örn: 391827461"
              />
              <Select
                id="mv-wev"
                name="webhookEventId"
                label="İlgili Webhook Kaydı (Opsiyonel)"
                options={[
                  { value: "", label: "Bağlantı Yok / Doğrudan API İncelemesi" },
                  ...reviewWebhooks.map((w) => ({
                    value: w.id,
                    label: `${w.eventType} · #${w.shopierOrderId ?? "?"} (${w.errorReason?.slice(0, 45) ?? ""})`,
                  })),
                ]}
              />
              <Input
                id="mv-ev"
                name="evidenceRef"
                label="İşlem Kanıtı / Shopier İşlem Referansı"
                required
                placeholder="Örn: API_VERIFIED_TX_391827461"
              />
              <Textarea
                id="mv-rsn"
                name="reason"
                label="Yönetici Doğrulama Gerekçesi (Audit Loga Yazılır)"
                required
                rows={2}
                placeholder="Örn: Müşteri not alanını boş bırakmış; e-posta ve ödeme tutarı API'den doğrulandı."
              />
              <Button
                type="button"
                variant="primary"
                disabled={isSubmitting || linkableOrders.length === 0}
                onClick={() => setConfirmOpen(true)}
              >
                Doğrula ve Siparişi Onayla
              </Button>
            </Form>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title={`Gelen Shopier Webhook Olayları (${webhooks.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={webhooks}
            emptyFallback={
              <EmptyState
                title="Henüz webhook olayı alınmadı"
                description="Shopier POST /api/webhooks/shopier bildirimleri geldiğinde idempotency anahtarıyla burada listelenir."
              />
            }
            columns={[
              { key: "ev", header: "Olay", render: (r) => <span className="font-mono text-xs">{r.eventType}</span> },
              { key: "sid", header: "Shopier ID", render: (r) => <span className="font-mono text-xs">{r.shopierOrderId ?? r.shopierRefundId ?? "—"}</span> },
              {
                key: "st",
                header: "Durum",
                render: (r) => (
                  <Badge
                    variant={
                      r.processingStatus === "processed"
                        ? "success"
                        : r.processingStatus === "review_required"
                          ? "warning"
                          : r.processingStatus === "rejected"
                            ? "danger"
                            : "neutral"
                    }
                  >
                    {r.processingStatus}
                  </Badge>
                ),
              },
              { key: "rep", header: "Tekrar", render: (r) => String(r.retryCount) },
              { key: "err", header: "Not / Neden", render: (r) => <span className="text-xs text-[var(--color-text-muted)]">{r.errorReason ?? "—"}</span> },
              {
                key: "dt",
                header: "Alındı (TSİ)",
                render: (r) => (
                  <span className="text-xs whitespace-nowrap">
                    {formatDateTimeIstanbul(new Date(r.receivedAt).toISOString())}
                  </span>
                ),
              },
            ]}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Doğrulanmış Ödemeler (${payments.length}) · Toplam POK Siparişi: ${orders.length}`} />
        <CardBody>
          <Table
            rowKey={(p) => p.id}
            data={payments}
            emptyFallback={
              <EmptyState
                title="Henüz doğrulanmış ödeme yok"
                description="Shopier webhook + API veya yönetici doğrulaması sonrası ödeme kayıtları burada oluşur."
              />
            }
            columns={[
              { key: "sid", header: "Shopier Sipariş ID", render: (p) => <span className="font-mono">{p.shopierOrderId ?? p.providerPaymentId}</span> },
              { key: "amt", header: "Tutar", render: (p) => formatCurrencyTry(p.amountKurus) },
              { key: "meth", header: "Doğrulama Yöntemi", render: (p) => p.verificationMethod },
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

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Manuel Ödeme Onayını Onayla"
        description="Bu işlem Shopier REST API doğrulaması yaptıktan sonra siparişi Ödendi olarak işaretler ve müşteriye hizmet haklarını tanımlar."
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setConfirmOpen(false)}>
              Vazgeç
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setConfirmOpen(false);
                manualFormRef.current?.requestSubmit();
              }}
            >
              Onayla ve Eşleştir
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--color-text-muted)]">
          Kanıt referansı ve doğrulama gerekçesi değiştirilemez audit log kaydına işlenecektir. Devam
          etmek istiyor musunuz?
        </p>
      </Modal>
    </div>
  );
}
