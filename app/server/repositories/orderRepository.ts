import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { ORDER_STATUS_EXPLANATIONS, ORDER_STATUS_LABELS } from "~/lib/domainLabels";
import type { AppDatabase, IDatabaseAdapter } from "~/server/db/ports";
import {
  orderItems,
  orders,
  payments,
  projects,
  refunds,
  serviceCategories,
  serviceFeatures,
  serviceProducts,
  serviceProductSnapshots,
  shopierOrders,
  shopierWebhookEvents,
  supportEntitlements,
  type AppRoleCode,
  type PokOrderStatus,
} from "~/server/db/schema";
import { getAdapterForDb } from "~/server/db/client";
import { hashClientIp, recordAuditLog, sha256Hex } from "~/server/services/security";
import {
  extractPokOrderCodeFromNote,
  getShopierApiClient,
  isHttpsWebhookRequest,
  parseDecimalMoneyToKurus,
  sanitizeShopierCheckoutUrl,
  verifyShopierWebhookSignature,
  type IShopierApiClient,
  type ShopierOrderRecord,
} from "~/server/services/shopier";

export { ORDER_STATUS_EXPLANATIONS, ORDER_STATUS_LABELS };

async function getIdempotentOrderResult(
  db: AppDatabase,
  requestKey: string,
  customerId: string,
  productId: string,
) {
  const [existing] = await db
    .select({
      orderId: orders.id,
      orderCode: orders.orderCode,
      customerId: orders.customerId,
      productId: serviceProductSnapshots.productId,
      checkoutUrl: orders.shopierCheckoutUrlUsed,
      amountKurus: orders.totalAmountKurus,
      currency: orders.currency,
      productName: serviceProductSnapshots.name,
    })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .innerJoin(serviceProductSnapshots, eq(serviceProductSnapshots.id, orderItems.productSnapshotId))
    .where(eq(orders.requestIdempotencyKey, requestKey))
    .limit(1);
  if (!existing) return null;
  if (existing.customerId !== customerId || existing.productId !== productId) {
    throw new Error("Bu sipariş isteği anahtarı farklı bir hesap veya paket için kullanılmış.");
  }
  if (!existing.checkoutUrl) throw new Error("Mevcut siparişin ödeme bağlantısı eksik; yönetici incelemesi gerekiyor.");
  return {
    orderId: existing.orderId,
    orderCode: existing.orderCode,
    checkoutUrl: existing.checkoutUrl,
    amountKurus: existing.amountKurus,
    currency: existing.currency,
    productName: existing.productName,
  };
}

/**
 * Doğrulanmış oturum sahibi müşteri için sunucuda fiyat hesaplayarak yeni POK siparişi oluşturur.
 * İstemciden fiyat/tutar/durum almaz; pasif veya Shopier checkout bağlantısı olmayan ürünlerde
 * kesinlikle sahte ödeme başlatmaz.
 */
export async function createPokOrderForCustomer(
  db: AppDatabase,
  adapter: IDatabaseAdapter,
  params: {
    customerId: string;
    customerCode: string;
    customerEmail: string;
    productId: string;
    idempotencyKey?: string;
    request?: Request;
  },
) {
  const requestKey = params.idempotencyKey?.trim() || null;
  if (requestKey && (!/^[A-Za-z0-9._:-]{16,128}$/.test(requestKey))) {
    throw new Error("Sipariş istek anahtarı geçersiz.");
  }
  if (requestKey) {
    const existing = await getIdempotentOrderResult(db, requestKey, params.customerId, params.productId);
    if (existing) return existing;
  }

  const [product] = await db
    .select()
    .from(serviceProducts)
    .where(eq(serviceProducts.id, params.productId))
    .limit(1);

  if (!product) {
    throw new Error("Seçilen hizmet paketi bulunamadı.");
  }
  if (!product.isActive) {
    throw new Error("Bu hizmet paketi şu anda satışa açık (aktif) değildir.");
  }
  if (product.priceKurus === null || !Number.isInteger(product.priceKurus) || product.priceKurus <= 0) {
    throw new Error("Bu hizmet paketinin TL fiyatı henüz belirlenmediği için sipariş başlatılamaz.");
  }
  const checkoutUrl = sanitizeShopierCheckoutUrl(product.shopierCheckoutUrl);
  if (!checkoutUrl) {
    throw new Error(
      "Bu paket için Shopier ödeme sayfası bağlantısı henüz yapılandırılmamıştır; sahte ödeme başlatılmaz.",
    );
  }

  const orderId = randomUUID();
  const orderCode = await adapter.assignNextOrderCode();
  const snapshotId = randomUUID();
  const featureRows = await db.select().from(serviceFeatures).where(eq(serviceFeatures.productId, product.id));
  const snapshotScope = JSON.stringify({
    revisionLimit: product.revisionLimit,
    pageLimit: product.pageLimit,
    supportMinutes: product.supportMinutes,
    extraMinutesAmount: product.extraMinutesAmount,
    included: featureRows.filter((f) => f.featureType === "included").map((f) => f.text),
    excluded: featureRows.filter((f) => f.featureType === "excluded").map((f) => f.text),
  });

  const now = new Date();
  try {
    await getAdapterForDb(db, adapter).executeAtomic([
    { sql: `INSERT INTO service_product_snapshots (id, product_id, order_id, name, description, price_kurus, currency, vat_display_mode, scope_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, params: [snapshotId, product.id, orderId, product.name, product.description, product.priceKurus, product.currency, product.vatDisplayMode, snapshotScope, now.getTime()] },
    { sql: `INSERT INTO orders (id, order_code, customer_id, customer_code, customer_email_snapshot, status, fulfillment_status, match_status, total_amount_kurus, currency, request_idempotency_key, shopier_checkout_url_used, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'pending_payment', 'awaiting_payment', 'unmatched', ?, ?, ?, ?, ?, ?)`, params: [orderId, orderCode, params.customerId, params.customerCode, params.customerEmail.trim().toLowerCase(), product.priceKurus, product.currency, requestKey, checkoutUrl, now.getTime(), now.getTime()] },
    { sql: `INSERT INTO order_items (id, order_id, service_product_id, product_snapshot_id, quantity, unit_price_kurus, total_kurus, created_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?)`, params: [randomUUID(), orderId, product.id, snapshotId, product.priceKurus, product.priceKurus, now.getTime()] },
    { sql: `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, details_json, ip_hash, created_at) VALUES (?, NULL, 'customer', 'ORDER_CREATED', 'order', ?, 'success', ?, ?, ?, ?)`, params: [randomUUID(), orderId, `${orderCode} oluşturuldu (${product.name}, ${product.priceKurus} kuruş).`, JSON.stringify({ orderCode, customerCode: params.customerCode, productId: product.id, amountKurus: product.priceKurus }), params.request ? hashClientIp(params.request) : null, now.getTime()] },
    ]);
  } catch (error) {
    if (requestKey) {
      const raced = await getIdempotentOrderResult(db, requestKey, params.customerId, params.productId);
      if (raced) return raced;
    }
    throw error;
  }

  return {
    orderId,
    orderCode,
    checkoutUrl,
    amountKurus: product.priceKurus,
    currency: product.currency,
    productName: product.name,
  };
}

/**
 * Aynı sipariş için ödeme yönlendirmesini güvenli biçimde kontrol eder.
 * Ödenmiş, iptal edilmiş, incelemedeki veya iade sürecindeki siparişlerde ikinci kez ödeme başlatılmasını engeller.
 */
export async function startCheckoutOnExistingOrder(
  db: AppDatabase,
  params: { orderId: string; customerId: string; request?: Request },
) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, params.orderId), eq(orders.customerId, params.customerId)))
    .limit(1);

  if (!order) {
    throw new Error("Sipariş bulunamadı veya erişim yetkiniz yok.");
  }
  if (order.status !== "pending_payment" && order.status !== "awaiting_verification") {
    throw new Error(
      `Bu sipariş (${ORDER_STATUS_LABELS[order.status]}) durumu nedeniyle yeniden ödeme başlatılamaz.`,
    );
  }
  const checkoutUrl = sanitizeShopierCheckoutUrl(order.shopierCheckoutUrlUsed);
  if (!checkoutUrl) {
    throw new Error("Siparişe bağlı geçerli bir Shopier ödeme bağlantısı bulunamadı.");
  }

  const now = new Date();
  await db
    .update(orders)
    .set({ checkoutRedirectedAt: order.checkoutRedirectedAt ?? now, updatedAt: now })
    .where(eq(orders.id, order.id));

  await recordAuditLog(db, {
    actorRole: "customer",
    action: "ORDER_CHECKOUT_REDIRECTED",
    targetType: "order",
    targetId: order.id,
    description: `${order.orderCode} için Shopier ödeme sayfasına yönlendirildi.`,
    request: params.request,
  });

  return { orderCode: order.orderCode, checkoutUrl };
}

/**
 * Müşterinin tarayıcı dönüş URL'sinde gelen `?payment=success` vb. parametreleri ASLA ödeme kanıtı
 * saymaz. Sipariş hala ödenmemişse yalnızca `awaiting_verification` durumuna çekebilir.
 */
export async function recordBrowserCheckoutReturn(
  db: AppDatabase,
  params: { orderId: string; customerId: string; claimedStatus?: string | null; request?: Request },
) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, params.orderId), eq(orders.customerId, params.customerId)))
    .limit(1);
  if (!order) return null;

  if (order.status === "pending_payment") {
    await db
      .update(orders)
      .set({ status: "awaiting_verification", updatedAt: new Date() })
      .where(eq(orders.id, order.id));
  }

  await recordAuditLog(db, {
    actorRole: "customer",
    action: "CHECKOUT_BROWSER_RETURN_UNVERIFIED",
    targetType: "order",
    targetId: order.id,
    description: "Tarayıcı dönüşü alındı; ödeme durumu sunucu doğrulaması olmadan değiştirilmedi.",
    details: { claimedStatus: params.claimedStatus ?? null, currentStatus: order.status },
    request: params.request,
  });

  return order;
}

export async function cancelOrderByCustomer(
  db: AppDatabase,
  params: { orderId: string; customerId: string; request?: Request },
) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, params.orderId), eq(orders.customerId, params.customerId)))
    .limit(1);
  if (!order) throw new Error("Sipariş bulunamadı.");
  if (order.status !== "pending_payment" && order.status !== "awaiting_verification") {
    throw new Error("Yalnızca ödeme bekleyen siparişler iptal edilebilir.");
  }

  await db
    .update(orders)
    .set({ status: "cancelled", fulfillmentStatus: "cancelled", updatedAt: new Date() })
    .where(eq(orders.id, order.id));

  await recordAuditLog(db, {
    actorRole: "customer",
    action: "ORDER_CANCELLED_BY_CUSTOMER",
    targetType: "order",
    targetId: order.id,
    description: `${order.orderCode} müşteri tarafından iptal edildi.`,
    request: params.request,
  });
}

export async function getCustomerOrders(db: AppDatabase, customerId: string) {
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.customerId, customerId))
    .orderBy(desc(orders.createdAt));

  if (rows.length === 0) return [];
  const orderIds = rows.map((r) => r.id);
  const items = await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds));
  const snapIds = items.map((i) => i.productSnapshotId);
  const snaps =
    snapIds.length > 0
      ? await db
          .select()
          .from(serviceProductSnapshots)
          .where(inArray(serviceProductSnapshots.id, snapIds))
      : [];
  const snapMap = new Map(snaps.map((s) => [s.id, s]));

  return rows.map((o) => {
    const oItems = items
      .filter((i) => i.orderId === o.id)
      .map((i) => ({ ...i, snapshot: snapMap.get(i.productSnapshotId) ?? null }));
    return {
      ...o,
      items: oItems,
      primaryServiceName: oItems[0]?.snapshot?.name ?? "Hizmet Paketi",
    };
  });
}

export async function getCustomerOrderDetail(
  db: AppDatabase,
  orderId: string,
  customerId: string,
) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
    .limit(1);
  if (!order) return null;

  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const snapIds = items.map((i) => i.productSnapshotId);
  const snaps =
    snapIds.length > 0
      ? await db
          .select()
          .from(serviceProductSnapshots)
          .where(inArray(serviceProductSnapshots.id, snapIds))
      : [];
  const snapMap = new Map(snaps.map((s) => [s.id, s]));

  const orderPayments = await db
    .select()
    .from(payments)
    .where(eq(payments.pokOrderId, order.id));
  const orderRefunds = await db
    .select()
    .from(refunds)
    .where(eq(refunds.pokOrderId, order.id));

  return {
    order,
    items: items.map((i) => {
      const snapshot = snapMap.get(i.productSnapshotId) ?? null;
      let scope: {
        includedFeatures?: string[];
        excludedFeatures?: string[];
        revisionLimit?: number | null;
        pageLimit?: number | null;
        supportMinutes?: number | null;
        extraMinutesAmount?: number | null;
      } = {};
      if (snapshot?.scopeJson) {
        try {
          scope = JSON.parse(snapshot.scopeJson);
        } catch {
          scope = {};
        }
      }
      return { ...i, snapshot, scope };
    }),
    payments: orderPayments,
    refunds: orderRefunds,
  };
}

/**
 * Yalnızca ödemesi sunucu tarafından doğrulanmış (`status === "paid"`) siparişler için
 * idempotent olarak hizmet haklarını (aylık/ek destek dakikası veya web tasarım projesi) tanımlar.
 * Otomatik tekrarlayan yenileme yapmaz.
 */
export async function grantEntitlementsForPaidOrder(
  db: AppDatabase,
  params: { pokOrderId: string; shopierOrderBridgeId?: string | null; actorUserId?: string | null },
) {
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, params.pokOrderId))
    .limit(1);

  if (!order || order.status !== "paid") {
    return { granted: false, reason: "order_not_paid" as const };
  }

  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  if (items.length === 0) return { granted: false, reason: "no_items" as const };

  const now = new Date();
  let grantedAny = false;

  for (const item of items) {
    const [snap] = await db
      .select()
      .from(serviceProductSnapshots)
      .where(eq(serviceProductSnapshots.id, item.productSnapshotId))
      .limit(1);
    if (!snap) continue;

    let scope: {
      supportMinutes?: number | null;
      extraMinutesAmount?: number | null;
      revisionLimit?: number | null;
      pageLimit?: number | null;
    };
    try {
      scope = JSON.parse(snap.scopeJson);
    } catch {
      scope = {};
    }

    const [product] = item.serviceProductId
      ? await db
          .select()
          .from(serviceProducts)
          .where(eq(serviceProducts.id, item.serviceProductId))
          .limit(1)
      : [];

    const [cat] = product
      ? await db
          .select()
          .from(serviceCategories)
          .where(eq(serviceCategories.id, product.categoryId))
          .limit(1)
      : [];

    const minutesToGrant =
      (scope.supportMinutes ?? 0) > 0
        ? scope.supportMinutes!
        : (scope.extraMinutesAmount ?? 0) > 0
          ? scope.extraMinutesAmount!
          : 0;

    if (minutesToGrant > 0) {
      const [existingEnt] = await db
        .select()
        .from(supportEntitlements)
        .where(eq(supportEntitlements.pokOrderId, order.id))
        .limit(1);

      if (!existingEnt) {
        const isMonthly = (scope.supportMinutes ?? 0) > 0;
        const periodEnd = isMonthly
          ? new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
          : null;

        let subscriptionId: string | null = null;
        if (isMonthly && product) {
          subscriptionId = randomUUID();
        }

        const entitlementId = randomUUID();
        await getAdapterForDb(db).executeAtomic([
          ...(subscriptionId && product ? [{ sql: `INSERT INTO subscriptions (id, customer_id, product_id, last_order_id, period_start_utc, period_end_utc, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`, params: [subscriptionId, order.customerId, product.id, params.shopierOrderBridgeId ?? null, now.getTime(), periodEnd!.getTime(), now.getTime()] }] : []),
          { sql: `INSERT INTO support_entitlements (id, customer_id, subscription_id, order_id, pok_order_id, total_minutes, used_minutes, valid_from_utc, valid_until_utc, status) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'active')`, params: [entitlementId, order.customerId, subscriptionId, params.shopierOrderBridgeId ?? null, order.id, minutesToGrant, now.getTime(), periodEnd?.getTime() ?? null] },
          { sql: `INSERT INTO support_usage (id, entitlement_id, customer_id, session_id, idempotency_key, delta_minutes, reason_type, note, actor_user_id, created_at) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`, params: [randomUUID(), entitlementId, order.customerId, `order-grant:${order.id}`, minutesToGrant, isMonthly ? "monthly_package_activation" : "extra_package_activation", `${order.orderCode} ödemesi doğrulandı (+${minutesToGrant} dk).`, params.actorUserId ?? null, now.getTime()] },
          { sql: `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, details_json, created_at) VALUES (?, ?, 'system', 'ORDER_SUPPORT_ENTITLEMENT_GRANTED', 'support_entitlement', ?, 'success', ?, ?, ?)`, params: [randomUUID(), params.actorUserId ?? null, entitlementId, `${order.orderCode} için ${minutesToGrant} dk destek hakkı tanımlandı.`, JSON.stringify({ pokOrderId: order.id, totalMinutes: minutesToGrant, isMonthly }), now.getTime()] },
        ]);
        grantedAny = true;
      }
    }

    if (cat?.slug === "web_design") {
      const [existingProj] = await db
        .select()
        .from(projects)
        .where(eq(projects.pokOrderId, order.id))
        .limit(1);

      if (!existingProj) {
        const projectId = randomUUID();
        const projectCode = `PRJ-${now.getUTCFullYear()}-${randomUUID().slice(0, 6).toUpperCase()}`;
        await getAdapterForDb(db).executeAtomic([
          { sql: `INSERT INTO projects (id, project_code, customer_id, customer_code, order_id, pok_order_id, title, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'brief_pending', ?, ?, ?)`, params: [projectId, projectCode, order.customerId, order.customerCode, params.shopierOrderBridgeId ?? null, order.id, `${snap.name} (${order.orderCode})`, "Shopier ödemesi doğrulandıktan sonra otomatik başlatıldı.", now.getTime(), now.getTime()] },
          { sql: `INSERT INTO project_status_history (id, project_id, from_status, to_status, changed_by_user_id, note, created_at) VALUES (?, ?, NULL, 'brief_pending', ?, ?, ?)`, params: [randomUUID(), projectId, params.actorUserId ?? null, `${order.orderCode} ödemesi doğrulandı; brief bekleniyor.`, now.getTime()] },
          { sql: `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, created_at) VALUES (?, ?, 'system', 'ORDER_PROJECT_CREATED', 'project', ?, 'success', ?, ?)`, params: [randomUUID(), params.actorUserId ?? null, projectId, `${order.orderCode} için ödeme sonrası proje oluşturuldu.`, now.getTime()] },
        ]);
        grantedAny = true;
      }
    }
  }

  return { granted: grantedAny, reason: "ok" as const };
}

async function ensureShopierOrderBridgeAndPayment(
  db: AppDatabase,
  params: {
    pokOrder: typeof orders.$inferSelect;
    shopierOrder: ShopierOrderRecord;
    verificationMethod: "webhook_hmac_and_api" | "admin_manual" | "api_recheck";
    actorUserId?: string | null;
  },
) {
  const { pokOrder, shopierOrder } = params;
  const now = new Date();
  const buyerEmail =
    shopierOrder.shippingInfo?.email?.trim().toLowerCase() ??
    shopierOrder.billingInfo?.email?.trim().toLowerCase() ??
    null;

  const [item] = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, pokOrder.id))
    .limit(1);
  if (!item) throw new Error("Sipariş kalemi bulunamadı.");

  const [existingBridge] = await db
    .select()
    .from(shopierOrders)
    .where(eq(shopierOrders.shopierOrderId, shopierOrder.id))
    .limit(1);

  const idempotencyKey = `shopier-order:${shopierOrder.id}`;
  const candidateBridgeId = existingBridge?.id ?? randomUUID();
  await getAdapterForDb(db).executeAtomic([
    { sql: `INSERT OR IGNORE INTO shopier_orders (id, order_code, customer_id, pok_order_id, product_snapshot_id, shopier_order_id, buyer_email, buyer_note, amount_kurus, currency, payment_status, fulfillment_status, created_at, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?, ?)`, params: [candidateBridgeId, pokOrder.orderCode, pokOrder.customerId, pokOrder.id, item.productSnapshotId, shopierOrder.id, buyerEmail, shopierOrder.note?.slice(0, 250) ?? null, pokOrder.totalAmountKurus, pokOrder.currency, shopierOrder.status ?? "unfulfilled", now.getTime(), now.getTime()] },
    { sql: `INSERT OR IGNORE INTO payments (id, order_id, pok_order_id, provider, provider_payment_id, shopier_order_id, idempotency_key, amount_kurus, currency, verification_method, status, details_json, verified_at, created_at) SELECT ?, id, ?, 'shopier', ?, ?, ?, ?, ?, ?, 'paid', ?, ?, ? FROM shopier_orders WHERE shopier_order_id = ?`, params: [randomUUID(), pokOrder.id, shopierOrder.id, shopierOrder.id, idempotencyKey, pokOrder.totalAmountKurus, pokOrder.currency, params.verificationMethod, JSON.stringify({ shopierOrderId: shopierOrder.id, shopierFulfillmentStatus: shopierOrder.status, paymentMethod: shopierOrder.paymentMethod ?? null }), now.getTime(), now.getTime(), shopierOrder.id] },
    { sql: `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, details_json, created_at) SELECT ?, ?, 'system', 'SHOPIER_PAYMENT_VERIFIED', 'order', ?, 'success', ?, ?, ? WHERE changes() = 1`, params: [randomUUID(), params.actorUserId ?? null, pokOrder.id, `${pokOrder.orderCode} Shopier API ile doğrulandı ve ödeme kaydı işlendi.`, JSON.stringify({ shopierOrderId: shopierOrder.id, verificationMethod: params.verificationMethod }), now.getTime()] },
  ]);
  const [bridge] = await db.select().from(shopierOrders).where(eq(shopierOrders.shopierOrderId, shopierOrder.id)).limit(1);
  if (!bridge) throw new Error("Shopier sipariş köprüsü işlem sonrası bulunamadı.");
  if (bridge.pokOrderId !== pokOrder.id) throw new Error("Shopier sipariş kimliği başka bir POK siparişiyle eşleşiyor.");
  return { bridgeId: bridge.id };
}

export interface WebhookProcessResult {
  httpStatus: number;
  ok: boolean;
  processingStatus:
    | "processed"
    | "duplicate"
    | "review_required"
    | "rejected"
    | "ignored"
    | "failed";
  message: string;
  pokOrderId?: string | null;
}

/**
 * Resmî Shopier REST Webhook uç noktası işlemcisi:
 * - HTTPS kontrolü
 * - Ham gövde (rawBody) üzerinden HMAC-SHA256 (`Shopier-Signature`) sabit zamanlı doğrulama
 * - Tekrar bildirimlere karşı idempotency (`shopier_webhook_events`)
 * - `order.created` tek başına paid kabul edilmez -> REST API (`GET /orders/{id}`) doğrulaması
 * - Sıkı eşleştirme kuralı (benzersiz `ORD-...` kodu + tutar + para birimi + e-posta + ürün ref);
 *   belirsizlikte asla otomatik onay vermez (`review_required`)
 * - 5 saniye kuralına uygun kısa sürede yanıt döner
 */
export async function processShopierWebhook(
  db: AppDatabase,
  params: {
    request: Request;
    rawBody: string;
    webhookToken: string | null;
    apiClient?: IShopierApiClient;
  },
): Promise<WebhookProcessResult> {
  if (!isHttpsWebhookRequest(params.request)) {
    await recordAuditLog(db, {
      actorRole: "system",
      action: "SHOPIER_WEBHOOK_REJECTED_INSECURE_HTTP",
      targetType: "webhook",
      targetId: "shopier",
      outcome: "failed",
      description: "HTTPS olmayan webhook isteği reddedildi.",
      request: params.request,
    });
    return {
      httpStatus: 400,
      ok: false,
      processingStatus: "rejected",
      message: "Webhook yalnızca HTTPS üzerinden kabul edilir.",
    };
  }

  if (!params.webhookToken) {
    await recordAuditLog(db, {
      actorRole: "system",
      action: "SHOPIER_WEBHOOK_TOKEN_MISSING",
      targetType: "webhook",
      targetId: "shopier",
      outcome: "failed",
      description: "SHOPIER_WEBHOOK_TOKEN tanımlı olmadığı için webhook doğrulanamadı.",
      request: params.request,
    });
    return {
      httpStatus: 503,
      ok: false,
      processingStatus: "rejected",
      message: "Shopier webhook sırrı yapılandırılmamış.",
    };
  }

  const signature = params.request.headers.get("shopier-signature");
  if (!verifyShopierWebhookSignature(params.rawBody, signature, params.webhookToken)) {
    await recordAuditLog(db, {
      actorRole: "system",
      action: "SHOPIER_WEBHOOK_INVALID_SIGNATURE",
      targetType: "webhook",
      targetId: "shopier",
      outcome: "failed",
      description: "Geçersiz veya değiştirilmiş Shopier-Signature imzası reddedildi.",
      request: params.request,
    });
    return {
      httpStatus: 403,
      ok: false,
      processingStatus: "rejected",
      message: "Geçersiz webhook imzası.",
    };
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(params.rawBody) as Record<string, unknown>;
  } catch {
    return {
      httpStatus: 400,
      ok: false,
      processingStatus: "rejected",
      message: "Geçersiz JSON gövde.",
    };
  }

  const eventType = String(parsed.event || parsed.eventType || parsed.event_type || "").trim();
  const data =
    parsed.data && typeof parsed.data === "object"
      ? (parsed.data as Record<string, unknown>)
      : parsed;

  if (!eventType) {
    return {
      httpStatus: 400,
      ok: false,
      processingStatus: "rejected",
      message: "Webhook olay türü eksik.",
    };
  }

  const isRefundEvent = eventType.startsWith("refund.");
  const shopierRefundId = isRefundEvent ? String(data.id || data.refundId || "").trim() || null : null;
  const shopierOrderId = isRefundEvent
    ? String(data.orderId || data.order_id || "").trim() || null
    : String(data.id || data.orderId || data.order_id || "").trim() || null;

  if (!shopierOrderId && !shopierRefundId) {
    return {
      httpStatus: 400,
      ok: false,
      processingStatus: "rejected",
      message: "Shopier sipariş veya iade kimliği eksik.",
    };
  }

  const deliveryKey = `${eventType}:${shopierOrderId ?? ""}:${shopierRefundId ?? ""}:${sha256Hex(params.rawBody)}`;
  const [duplicate] = await db
    .select()
    .from(shopierWebhookEvents)
    .where(eq(shopierWebhookEvents.deliveryKey, deliveryKey))
    .limit(1);

  if (duplicate && duplicate.processingStatus !== "failed") {
    await db.update(shopierWebhookEvents)
      .set({ retryCount: duplicate.retryCount + 1 })
      .where(eq(shopierWebhookEvents.id, duplicate.id));
    return {
      httpStatus: 200,
      ok: true,
      processingStatus: "duplicate",
      message: "Tekrarlanan webhook olayı idempotent olarak atlandı.",
      pokOrderId: duplicate.pokOrderId,
    };
  }

  const webhookEventId = duplicate?.id ?? randomUUID();
  const now = new Date();
  const sanitizedSummary = JSON.stringify({
    eventType,
    shopierOrderId,
    shopierRefundId,
    status: data.status ?? null,
    paymentStatus: data.paymentStatus ?? null,
    currency: data.currency ?? null,
    notePreview: typeof data.note === "string" ? data.note.slice(0, 120) : null,
  });

  if (duplicate) {
    await db.update(shopierWebhookEvents).set({
      processingStatus: "received", errorReason: null, retryCount: duplicate.retryCount + 1, processedAt: null,
    }).where(eq(shopierWebhookEvents.id, webhookEventId));
  } else {
    await db.insert(shopierWebhookEvents).values({
      id: webhookEventId,
      deliveryKey,
      eventType,
      shopierOrderId,
      shopierRefundId,
      signatureValid: true,
      processingStatus: "received",
      retryCount: 0,
      sanitizedSummaryJson: sanitizedSummary,
      receivedAt: now,
    });
  }

  const apiClient = params.apiClient ?? getShopierApiClient();

  try {
    if (isRefundEvent) {
      return await handleRefundWebhookEvent(db, {
        webhookEventId, eventType, shopierOrderId, shopierRefundId,
        rawRefundData: data, apiClient, request: params.request,
      });
    }
    if (eventType === "order.created" || eventType === "order.fulfilled" || eventType === "order.addressUpdated") {
      return await handleOrderWebhookEvent(db, {
        webhookEventId, eventType, shopierOrderId: shopierOrderId!, apiClient, request: params.request,
      });
    }
    await db.update(shopierWebhookEvents).set({ processingStatus: "ignored", processedAt: new Date() })
      .where(eq(shopierWebhookEvents.id, webhookEventId));
    return { httpStatus: 200, ok: true, processingStatus: "ignored", message: `Desteklenen ancak sipariş akışı gerektirmeyen olay: ${eventType}` };
  } catch {
    // Preserve the event for an idempotent retry. Never log the raw body or provider secrets.
    await db.update(shopierWebhookEvents).set({
      processingStatus: "failed", errorReason: "Webhook işlenirken geçici bir işlem hatası oluştu.", processedAt: new Date(),
    }).where(eq(shopierWebhookEvents.id, webhookEventId));
    return { httpStatus: 503, ok: false, processingStatus: "failed", message: "Webhook geçici olarak işlenemedi; güvenli tekrar denenebilir." };
  }
}

async function handleOrderWebhookEvent(
  db: AppDatabase,
  params: {
    webhookEventId: string;
    eventType: string;
    shopierOrderId: string;
    apiClient: IShopierApiClient;
    request: Request;
  },
): Promise<WebhookProcessResult> {
  const { webhookEventId, shopierOrderId, apiClient } = params;

  if (!apiClient.isConfigured()) {
    const reason = "SHOPIER_PAT eksik olduğu için sipariş REST API üzerinden doğrulanamadı; yönetici incelemesine alındı.";
    await db
      .update(shopierWebhookEvents)
      .set({ processingStatus: "review_required", errorReason: reason, processedAt: new Date() })
      .where(eq(shopierWebhookEvents.id, webhookEventId));

    await recordAuditLog(db, {
      actorRole: "system",
      action: "SHOPIER_API_UNCONFIGURED_REVIEW_REQUIRED",
      targetType: "shopier_webhook_event",
      targetId: webhookEventId,
      description: reason,
      details: { shopierOrderId, eventType: params.eventType },
      request: params.request,
    });

    return {
      httpStatus: 200,
      ok: true,
      processingStatus: "review_required",
      message: reason,
    };
  }

  const verifiedOrder = await apiClient.fetchOrderById(shopierOrderId);
  if (!verifiedOrder) {
    const reason = "Shopier REST API (GET /orders/{id}) siparişi döndürmedi; yönetici incelemesine alındı.";
    await db
      .update(shopierWebhookEvents)
      .set({ processingStatus: "review_required", errorReason: reason, processedAt: new Date() })
      .where(eq(shopierWebhookEvents.id, webhookEventId));
    return {
      httpStatus: 200,
      ok: true,
      processingStatus: "review_required",
      message: reason,
    };
  }

  // Resmi API yanıtı ödeme durumunu kesin olarak "paid" göstermiyorsa ASLA onaylama
  if (verifiedOrder.paymentStatus !== "paid") {
    const reason = `Shopier API ödeme durumu '${verifiedOrder.paymentStatus}'; henüz ödenmiş kabul edilmedi.`;
    await db
      .update(shopierWebhookEvents)
      .set({
        processingStatus: "processed",
        errorReason: reason,
        sanitizedSummaryJson: JSON.stringify({
          eventType: params.eventType,
          shopierOrderId,
          paymentStatus: verifiedOrder.paymentStatus,
          fulfillmentStatus: verifiedOrder.status,
          currency: verifiedOrder.currency,
          total: verifiedOrder.totals?.total ?? null,
        }),
        processedAt: new Date(),
      })
      .where(eq(shopierWebhookEvents.id, webhookEventId));

    return {
      httpStatus: 200,
      ok: true,
      processingStatus: "processed",
      message: reason,
    };
  }

  // Aynı Shopier sipariş ID'si daha önce bağlanmış mı?
  const [alreadyLinkedOrder] = await db
    .select()
    .from(orders)
    .where(eq(orders.shopierOrderId, shopierOrderId))
    .limit(1);

  if (alreadyLinkedOrder) {
    await ensureShopierOrderBridgeAndPayment(db, {
      pokOrder: alreadyLinkedOrder,
      shopierOrder: verifiedOrder,
      verificationMethod: "webhook_hmac_and_api",
    });
    await grantEntitlementsForPaidOrder(db, { pokOrderId: alreadyLinkedOrder.id });
    await db
      .update(shopierWebhookEvents)
      .set({
        pokOrderId: alreadyLinkedOrder.id,
        processingStatus: "processed",
        processedAt: new Date(),
      })
      .where(eq(shopierWebhookEvents.id, webhookEventId));

    return {
      httpStatus: 200,
      ok: true,
      processingStatus: "processed",
      message: "Zaten eşleştirilmiş Shopier siparişi idempotent olarak teyit edildi.",
      pokOrderId: alreadyLinkedOrder.id,
    };
  }

  const sanitizedSnapshot = JSON.stringify({
    eventType: params.eventType,
    shopierOrderId: verifiedOrder.id,
    paymentStatus: verifiedOrder.paymentStatus,
    fulfillmentStatus: verifiedOrder.status,
    currency: verifiedOrder.currency,
    total: verifiedOrder.totals?.total ?? null,
    buyerEmail: verifiedOrder.shippingInfo?.email ?? verifiedOrder.billingInfo?.email ?? null,
    note: verifiedOrder.note?.slice(0, 160) ?? null,
    lineItemProductIds: (verifiedOrder.lineItems ?? []).map((li) => li.productId),
  });

  // Sıkı eşleştirme: siparişteki note alanında benzersiz ORD-YYYY-XXXXXX olmalı
  const extracted = extractPokOrderCodeFromNote(verifiedOrder.note);
  if (!extracted.code || extracted.ambiguous) {
    const reason = extracted.ambiguous
      ? "Sipariş notunda birden fazla POK sipariş kodu bulundu; otomatik eşleştirme reddedildi."
      : "Sipariş notunda benzersiz POK sipariş kodu (ORD-...) bulunamadı; yalnızca e-posta ve tutar eşleşmesi ile otomatik onay verilmez.";

    await db
      .update(shopierWebhookEvents)
      .set({
        processingStatus: "review_required",
        errorReason: reason,
        sanitizedSummaryJson: sanitizedSnapshot,
        processedAt: new Date(),
      })
      .where(eq(shopierWebhookEvents.id, webhookEventId));

    await recordAuditLog(db, {
      actorRole: "system",
      action: "SHOPIER_ORDER_AMBIGUOUS_REVIEW_REQUIRED",
      targetType: "shopier_webhook_event",
      targetId: webhookEventId,
      description: reason,
      details: { shopierOrderId: verifiedOrder.id, currency: verifiedOrder.currency, total: verifiedOrder.totals?.total },
      request: params.request,
    });

    return {
      httpStatus: 200,
      ok: true,
      processingStatus: "review_required",
      message: reason,
    };
  }

  const [pokOrder] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderCode, extracted.code))
    .limit(1);

  if (!pokOrder) {
    const reason = `Sipariş notundaki '${extracted.code}' kodu POK sisteminde bulunamadı.`;
    await db
      .update(shopierWebhookEvents)
      .set({
        processingStatus: "review_required",
        errorReason: reason,
        sanitizedSummaryJson: sanitizedSnapshot,
        processedAt: new Date(),
      })
      .where(eq(shopierWebhookEvents.id, webhookEventId));
    return { httpStatus: 200, ok: true, processingStatus: "review_required", message: reason };
  }

  if (pokOrder.status === "cancelled" || pokOrder.status === "refunded") {
    const reason = `${pokOrder.orderCode} '${pokOrder.status}' durumunda olduğu için otomatik onay verilmedi.`;
    await db
      .update(shopierWebhookEvents)
      .set({
        pokOrderId: pokOrder.id,
        processingStatus: "review_required",
        errorReason: reason,
        sanitizedSummaryJson: sanitizedSnapshot,
        processedAt: new Date(),
      })
      .where(eq(shopierWebhookEvents.id, webhookEventId));
    await recordAuditLog(db, {
      actorRole: "system",
      action: "SHOPIER_PAID_EVENT_ON_CANCELLED_ORDER",
      targetType: "order",
      targetId: pokOrder.id,
      outcome: "failed",
      description: reason,
      details: { shopierOrderId: verifiedOrder.id },
      request: params.request,
    });
    return {
      httpStatus: 200,
      ok: true,
      processingStatus: "review_required",
      message: reason,
      pokOrderId: pokOrder.id,
    };
  }

  // Tutar, para birimi, e-posta ve ürün referansı doğrulaması
  const mismatches: string[] = [];
  const verifiedTotalKurus = parseDecimalMoneyToKurus(verifiedOrder.totals?.total);
  if (verifiedOrder.currency !== pokOrder.currency) {
    mismatches.push(`Para birimi uyuşmazlığı (${verifiedOrder.currency} != ${pokOrder.currency})`);
  }
  if (verifiedTotalKurus === null || verifiedTotalKurus !== pokOrder.totalAmountKurus) {
    mismatches.push(
      `Tutar uyuşmazlığı (${verifiedTotalKurus ?? "geçersiz"} kuruş != ${pokOrder.totalAmountKurus} kuruş)`,
    );
  }
  const shopierBuyerEmail = (
    verifiedOrder.shippingInfo?.email ||
    verifiedOrder.billingInfo?.email ||
    ""
  )
    .trim()
    .toLowerCase();
  if (shopierBuyerEmail && shopierBuyerEmail !== pokOrder.customerEmailSnapshot.trim().toLowerCase()) {
    mismatches.push("Müşteri e-posta uyuşmazlığı");
  }

  const [item] = await db.select().from(orderItems).where(eq(orderItems.orderId, pokOrder.id)).limit(1);
  if (item?.serviceProductId) {
    const [prod] = await db
      .select()
      .from(serviceProducts)
      .where(eq(serviceProducts.id, item.serviceProductId))
      .limit(1);
    if (prod?.shopierProductRef) {
      const hasMatchingLineItem = (verifiedOrder.lineItems ?? []).some(
        (li) => String(li.productId) === String(prod.shopierProductRef),
      );
      if (!hasMatchingLineItem) {
        mismatches.push(`Ürün kimliği uyuşmazlığı (beklenen ${prod.shopierProductRef})`);
      }
    }
  }

  if (mismatches.length > 0) {
    const reason = mismatches.join("; ");
    await db
      .update(orders)
      .set({
        status: "review_required",
        matchStatus: "review_required",
        reviewReason: reason,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, pokOrder.id));

    await db
      .update(shopierWebhookEvents)
      .set({
        pokOrderId: pokOrder.id,
        processingStatus: "review_required",
        errorReason: reason,
        sanitizedSummaryJson: sanitizedSnapshot,
        processedAt: new Date(),
      })
      .where(eq(shopierWebhookEvents.id, webhookEventId));

    await recordAuditLog(db, {
      actorRole: "system",
      action: "SHOPIER_ORDER_MISMATCH_REVIEW_REQUIRED",
      targetType: "order",
      targetId: pokOrder.id,
      outcome: "failed",
      description: `${pokOrder.orderCode}: ${reason}`,
      details: { shopierOrderId: verifiedOrder.id, mismatches },
      request: params.request,
    });

    return {
      httpStatus: 200,
      ok: true,
      processingStatus: "review_required",
      message: reason,
      pokOrderId: pokOrder.id,
    };
  }

  // A Shopier order ID is globally unique. Never let a second POK order reuse an
  // existing bridge (even if its note points at a different, otherwise valid order).
  const [existingBridge] = await db
    .select()
    .from(shopierOrders)
    .where(eq(shopierOrders.shopierOrderId, verifiedOrder.id))
    .limit(1);
  if (existingBridge && existingBridge.pokOrderId !== pokOrder.id) {
    const reason = "Bu Shopier siparişi başka bir POK siparişine bağlı; otomatik ödeme eşleştirmesi durduruldu.";
    await getAdapterForDb(db).executeAtomic([
      { sql: `UPDATE orders SET status = 'review_required', match_status = 'review_required', review_reason = ?, updated_at = ? WHERE id = ?`, params: [reason, Date.now(), pokOrder.id], minChanges: 1 },
      { sql: `UPDATE shopier_webhook_events SET pok_order_id = ?, processing_status = 'review_required', error_reason = ?, sanitized_summary_json = ?, processed_at = ? WHERE id = ?`, params: [pokOrder.id, reason, sanitizedSnapshot, Date.now(), webhookEventId], minChanges: 1 },
      { sql: `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, details_json, ip_hash, created_at) VALUES (?, NULL, 'system', 'SHOPIER_ORDER_ALREADY_LINKED_REVIEW_REQUIRED', 'order', ?, 'failed', ?, ?, ?, ?)`, params: [randomUUID(), pokOrder.id, reason, JSON.stringify({ shopierOrderId: verifiedOrder.id, existingPokOrderId: existingBridge.pokOrderId }), hashClientIp(params.request), Date.now()] },
    ]);
    return { httpStatus: 200, ok: true, processingStatus: "review_required", message: reason, pokOrderId: pokOrder.id };
  }

  // Tüm güvenlik ve eşleştirme kontrolleri geçti -> Paid + Payment + Hak aktivasyonu
  const now = new Date();
  await db
    .update(orders)
    .set({
      status: "paid",
      fulfillmentStatus: verifiedOrder.status === "fulfilled" ? "fulfilled" : "in_progress",
      matchStatus: "auto_matched",
      shopierOrderId: verifiedOrder.id,
      paidAt: pokOrder.paidAt ?? now,
      reviewReason: null,
      updatedAt: now,
    })
    .where(eq(orders.id, pokOrder.id));

  const { bridgeId } = await ensureShopierOrderBridgeAndPayment(db, {
    pokOrder,
    shopierOrder: verifiedOrder,
    verificationMethod: "webhook_hmac_and_api",
  });

  await grantEntitlementsForPaidOrder(db, {
    pokOrderId: pokOrder.id,
    shopierOrderBridgeId: bridgeId,
  });

  await db
    .update(shopierWebhookEvents)
    .set({
      pokOrderId: pokOrder.id,
      processingStatus: "processed",
      sanitizedSummaryJson: sanitizedSnapshot,
      processedAt: now,
    })
    .where(eq(shopierWebhookEvents.id, webhookEventId));

  await recordAuditLog(db, {
    actorRole: "system",
    action: "SHOPIER_PAYMENT_VERIFIED_AUTO",
    targetType: "order",
    targetId: pokOrder.id,
    description: `${pokOrder.orderCode} <-> Shopier #${verifiedOrder.id} otomatik doğrulandı ve ödendi işaretlendi.`,
    details: { shopierOrderId: verifiedOrder.id, amountKurus: pokOrder.totalAmountKurus },
    request: params.request,
  });

  return {
    httpStatus: 200,
    ok: true,
    processingStatus: "processed",
    message: `${pokOrder.orderCode} doğrulandı ve hizmet hakları tanımlandı.`,
    pokOrderId: pokOrder.id,
  };
}

async function handleRefundWebhookEvent(
  db: AppDatabase,
  params: {
    webhookEventId: string;
    eventType: string;
    shopierOrderId: string | null;
    shopierRefundId: string | null;
    rawRefundData: Record<string, unknown>;
    apiClient: IShopierApiClient;
    request: Request;
  },
): Promise<WebhookProcessResult> {
  const { webhookEventId, shopierRefundId, apiClient } = params;

  if (!shopierRefundId || !apiClient.isConfigured()) {
    const reason = "Shopier iade API doğrulaması yapılamadı; iade yönetici incelemesine alındı.";
    await db.update(shopierWebhookEvents)
      .set({ processingStatus: "review_required", errorReason: reason, processedAt: new Date() })
      .where(eq(shopierWebhookEvents.id, webhookEventId));
    return { httpStatus: 200, ok: true, processingStatus: "review_required", message: reason };
  }
  const verifiedRefund = await apiClient.fetchRefundById(shopierRefundId);
  if (!verifiedRefund) {
    const reason = "Shopier API iade kaydını doğrulayamadı; iade yönetici incelemesine alındı.";
    await db.update(shopierWebhookEvents)
      .set({ processingStatus: "review_required", errorReason: reason, processedAt: new Date() })
      .where(eq(shopierWebhookEvents.id, webhookEventId));
    return { httpStatus: 200, ok: true, processingStatus: "review_required", message: reason };
  }

  const refundOrderId = verifiedRefund.orderId;
  const refundStatus = verifiedRefund.status;
  const refundCurrency = verifiedRefund.currency;
  const refundTotalKurus = parseDecimalMoneyToKurus(verifiedRefund.total) ?? 0;

  if (!refundOrderId || !shopierRefundId) {
    await db
      .update(shopierWebhookEvents)
      .set({
        processingStatus: "review_required",
        errorReason: "İade olayı için Shopier sipariş/iade kimliği eksik.",
        processedAt: new Date(),
      })
      .where(eq(shopierWebhookEvents.id, webhookEventId));
    return {
      httpStatus: 200,
      ok: true,
      processingStatus: "review_required",
      message: "İade için sipariş bilgisi eksik.",
    };
  }

  const [pokOrder] = await db
    .select()
    .from(orders)
    .where(eq(orders.shopierOrderId, refundOrderId))
    .limit(1);

  const [paymentRow] = pokOrder
    ? await db.select().from(payments).where(eq(payments.pokOrderId, pokOrder.id)).limit(1)
    : [];

  if (!pokOrder || !paymentRow) {
    const reason = `İade olayı (${shopierRefundId}) henüz eşleştirilmiş bir POK ödeme kaydına bağlı değil.`;
    await db
      .update(shopierWebhookEvents)
      .set({ processingStatus: "review_required", errorReason: reason, processedAt: new Date() })
      .where(eq(shopierWebhookEvents.id, webhookEventId));
    return { httpStatus: 200, ok: true, processingStatus: "review_required", message: reason };
  }

  const [existingRefund] = await db
    .select()
    .from(refunds)
    .where(eq(refunds.shopierRefundId, shopierRefundId))
    .limit(1);

  const now = new Date();
  const pokRefundStatus =
    refundStatus === "succeeded"
      ? "completed"
      : refundStatus === "failed"
        ? "failed"
        : "requested";

  if (existingRefund?.status === "completed" && pokRefundStatus === "completed") {
    await db
      .update(shopierWebhookEvents)
      .set({
        pokOrderId: pokOrder.id,
        processingStatus: "duplicate",
        processedAt: now,
      })
      .where(eq(shopierWebhookEvents.id, webhookEventId));
    return {
      httpStatus: 200,
      ok: true,
      processingStatus: "duplicate",
      message: "Zaten tamamlanmış iade olayı tekrarlandı ve idempotent olarak atlandı.",
      pokOrderId: pokOrder.id,
    };
  }

  const nextOrderStatus: PokOrderStatus = pokRefundStatus === "requested"
    ? "refund_pending"
    : pokRefundStatus === "completed"
      ? (refundTotalKurus >= pokOrder.totalAmountKurus ? "refunded" : "partially_refunded")
      : pokOrder.status;
  await getAdapterForDb(db).executeAtomic([
    existingRefund
      ? { sql: `UPDATE refunds SET amount_kurus = ?, currency = ?, reason = ?, shopier_status = ?, status = ?, completed_at = CASE WHEN ? = 'completed' THEN COALESCE(completed_at, ?) ELSE NULL END WHERE id = ?`, params: [refundTotalKurus, refundCurrency, verifiedRefund.note ?? existingRefund.reason, refundStatus, pokRefundStatus, pokRefundStatus, now.getTime(), existingRefund.id], minChanges: 1 }
      : { sql: `INSERT INTO refunds (id, payment_id, order_id, pok_order_id, shopier_refund_id, shopier_order_id, amount_kurus, currency, reason, shopier_status, status, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, params: [randomUUID(), paymentRow.id, paymentRow.orderId, pokOrder.id, shopierRefundId, refundOrderId, refundTotalKurus, refundCurrency, verifiedRefund.note ?? "Shopier iade bildirimi", refundStatus, pokRefundStatus, now.getTime(), pokRefundStatus === "completed" ? now.getTime() : null] },
    { sql: `UPDATE orders SET status = CASE WHEN ? = 'requested' THEN 'refund_pending' WHEN ? = 'completed' THEN CASE WHEN (SELECT COALESCE(SUM(amount_kurus), 0) FROM refunds WHERE pok_order_id = ? AND status = 'completed') >= total_amount_kurus THEN 'refunded' ELSE 'partially_refunded' END ELSE status END, review_reason = CASE WHEN ? = 'completed' THEN 'İade sonrası kullanılabilir hakların değerlendirilmesi için yönetici incelemesi gerekiyor.' ELSE review_reason END, updated_at = ? WHERE id = ?`, params: [pokRefundStatus, pokRefundStatus, pokOrder.id, pokRefundStatus, now.getTime(), pokOrder.id], minChanges: 1 },
    { sql: `UPDATE shopier_webhook_events SET pok_order_id = ?, processing_status = 'processed', error_reason = ?, processed_at = ? WHERE id = ?`, params: [pokOrder.id, pokRefundStatus === "completed" ? "İade doğrulandı; destek hakları değişmeden bırakıldı ve yönetici incelemesi gerekiyor." : null, now.getTime(), webhookEventId], minChanges: 1 },
    { sql: `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, details_json, ip_hash, created_at) VALUES (?, NULL, 'system', 'SHOPIER_REFUND_EVENT_PROCESSED', 'order', ?, 'success', ?, ?, ?, ?)`, params: [randomUUID(), pokOrder.id, `${pokOrder.orderCode} iade olayı (${params.eventType} / ${refundStatus}) işlendi.`, JSON.stringify({ shopierRefundId, shopierOrderId: refundOrderId, refundTotalKurus, resultingStatus: nextOrderStatus }), hashClientIp(params.request), now.getTime()] },
  ]);

  return {
    httpStatus: 200,
    ok: true,
    processingStatus: "processed",
    message: `İade olayı işlendi (${nextOrderStatus}).`,
    pokOrderId: pokOrder.id,
  };
}

/**
 * Yönetici inceleme kuyruğu ve manuel eşleştirme/doğrulama fonksiyonları
 */
export async function listOrdersAndShopierQueueForAdmin(db: AppDatabase) {
  const [allOrders, allWebhooks, allPayments, allRefunds] = await Promise.all([
    db.select().from(orders).orderBy(desc(orders.createdAt)).limit(100),
    db.select().from(shopierWebhookEvents).orderBy(desc(shopierWebhookEvents.receivedAt)).limit(100),
    db.select().from(payments).orderBy(desc(payments.verifiedAt)).limit(100),
    db.select().from(refunds).orderBy(desc(refunds.createdAt)).limit(100),
  ]);

  const orderIds = allOrders.map((o) => o.id);
  const items =
    orderIds.length > 0
      ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
      : [];
  const snapIds = items.map((i) => i.productSnapshotId);
  const snaps =
    snapIds.length > 0
      ? await db
          .select()
          .from(serviceProductSnapshots)
          .where(inArray(serviceProductSnapshots.id, snapIds))
      : [];
  const snapMap = new Map(snaps.map((s) => [s.id, s]));

  return {
    orders: allOrders.map((o) => {
      const firstItem = items.find((i) => i.orderId === o.id);
      return {
        ...o,
        serviceName: firstItem ? snapMap.get(firstItem.productSnapshotId)?.name ?? "Hizmet" : "Hizmet",
      };
    }),
    webhooks: allWebhooks,
    payments: allPayments,
    refunds: allRefunds,
  };
}

export async function adminRequeryShopierOrder(
  db: AppDatabase,
  params: {
    shopierOrderId: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    apiClient?: IShopierApiClient;
    request?: Request;
  },
) {
  if (params.actorRole !== "admin") {
    throw new Error("Bu işlem yalnızca yöneticilere (admin) aittir.");
  }
  const client = params.apiClient ?? getShopierApiClient();
  if (!client.isConfigured()) {
    throw new Error("SHOPIER_PAT tanımlı olmadığı için Shopier REST API sorgusu yapılamadı.");
  }
  const shopierOrder = await client.fetchOrderById(params.shopierOrderId.trim());
  if (!shopierOrder) {
    throw new Error("Shopier REST API üzerinden belirtilen sipariş ID'si bulunamadı.");
  }

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "ADMIN_REQUERIED_SHOPIER_ORDER",
    targetType: "shopier_order",
    targetId: shopierOrder.id,
    description: `Yönetici Shopier siparişini REST API'den sorguladı (${shopierOrder.paymentStatus}).`,
    details: {
      paymentStatus: shopierOrder.paymentStatus,
      total: shopierOrder.totals?.total,
      currency: shopierOrder.currency,
    },
    request: params.request,
  });

  return shopierOrder;
}

export async function adminVerifyAndLinkOrderManual(
  db: AppDatabase,
  params: {
    targetPokOrderId: string;
    shopierOrderId: string;
    evidenceRef: string;
    reason: string;
    webhookEventId?: string | null;
    actorUserId: string;
    actorRole: AppRoleCode;
    apiClient?: IShopierApiClient;
    request?: Request;
  },
) {
  if (params.actorRole !== "admin") {
    throw new Error("Manuel ödeme doğrulama ve sipariş eşleştirme yalnızca Admin yetkisindedir.");
  }
  const shopierOrderId = params.shopierOrderId.trim();
  const reason = params.reason.trim();
  const evidenceRef = params.evidenceRef.trim();

  if (!shopierOrderId || reason.length < 5 || evidenceRef.length < 3) {
    throw new Error(
      "Shopier sipariş ID'si, işlem kanıt/referansı ve en az 5 karakterlik gerekçe zorunludur.",
    );
  }

  const [pokOrder] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, params.targetPokOrderId))
    .limit(1);
  if (!pokOrder) {
    throw new Error("Hedef POK siparişi bulunamadı.");
  }
  if (pokOrder.status === "cancelled" || pokOrder.status === "refunded") {
    throw new Error(`'${pokOrder.status}' durumundaki sipariş manuel olarak ödenmiş işaretlenemez.`);
  }

  // Aynı Shopier sipariş ID'sinin ikinci kez başka siparişte kullanılmasını engelle
  const [alreadyUsedOnOrder] = await db
    .select()
    .from(orders)
    .where(eq(orders.shopierOrderId, shopierOrderId))
    .limit(1);
  if (alreadyUsedOnOrder && alreadyUsedOnOrder.id !== pokOrder.id) {
    throw new Error(
      `Shopier #${shopierOrderId} siparişi zaten başka bir POK siparişine (${alreadyUsedOnOrder.orderCode}) bağlanmıştır.`,
    );
  }

  const client = params.apiClient ?? getShopierApiClient();
  if (!client.isConfigured()) {
    throw new Error(
      "Shopier REST API doğrulaması (SHOPIER_PAT) olmadan manuel ödeme onayı tamamlanamaz.",
    );
  }

  const verifiedOrder = await client.fetchOrderById(shopierOrderId);
  if (!verifiedOrder) {
    throw new Error(`Shopier REST API'de #${shopierOrderId} siparişi doğrulanamadı.`);
  }
  if (verifiedOrder.paymentStatus !== "paid") {
    throw new Error(
      `Shopier API'de sipariş ödeme durumu '${verifiedOrder.paymentStatus}' göründüğü için onay verilemez.`,
    );
  }

  const verifiedTotalKurus = parseDecimalMoneyToKurus(verifiedOrder.totals?.total);
  if (verifiedOrder.currency !== pokOrder.currency || verifiedTotalKurus !== pokOrder.totalAmountKurus) {
    throw new Error(
      `Shopier tutarı (${verifiedTotalKurus ?? "?"} ${verifiedOrder.currency}) ile POK siparişi (${pokOrder.totalAmountKurus} ${pokOrder.currency}) uyuşmuyor.`,
    );
  }

  const now = new Date();
  await db
    .update(orders)
    .set({
      status: "paid",
      fulfillmentStatus: verifiedOrder.status === "fulfilled" ? "fulfilled" : "in_progress",
      matchStatus: "manual_matched",
      shopierOrderId: verifiedOrder.id,
      paidAt: pokOrder.paidAt ?? now,
      reviewReason: reason,
      reviewEvidenceRef: evidenceRef,
      reviewedByUserId: params.actorUserId,
      reviewedAt: now,
      updatedAt: now,
    })
    .where(eq(orders.id, pokOrder.id));

  const { bridgeId } = await ensureShopierOrderBridgeAndPayment(db, {
    pokOrder,
    shopierOrder: verifiedOrder,
    verificationMethod: "admin_manual",
    actorUserId: params.actorUserId,
  });

  await grantEntitlementsForPaidOrder(db, {
    pokOrderId: pokOrder.id,
    shopierOrderBridgeId: bridgeId,
    actorUserId: params.actorUserId,
  });

  if (params.webhookEventId) {
    await db
      .update(shopierWebhookEvents)
      .set({
        pokOrderId: pokOrder.id,
        processingStatus: "processed",
        errorReason: `Yönetici manuel eşleştirmesi: ${reason}`,
        processedAt: now,
      })
      .where(eq(shopierWebhookEvents.id, params.webhookEventId));
  }

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "ADMIN_MANUAL_ORDER_VERIFIED",
    targetType: "order",
    targetId: pokOrder.id,
    description: `${pokOrder.orderCode} <-> Shopier #${shopierOrderId} yönetici tarafından doğrulandı.`,
    details: { shopierOrderId, evidenceRef, reason, amountKurus: pokOrder.totalAmountKurus },
    request: params.request,
  });

  return { orderCode: pokOrder.orderCode, shopierOrderId };
}
