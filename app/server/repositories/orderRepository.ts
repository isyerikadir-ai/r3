import { and, desc, eq, inArray } from "drizzle-orm";
import { ORDER_STATUS_EXPLANATIONS, ORDER_STATUS_LABELS } from "~/lib/domainLabels";
import { getAdapterForDb } from "~/server/db/client";
import type { AppDatabase, AtomicExecutionOptions, AtomicSqlStep, IDatabaseAdapter } from "~/server/db/ports";
import {
  customers,
  orderItems,
  orders,
  payments,
  refunds,
  serviceCategories,
  serviceFeatures,
  serviceProducts,
  serviceProductSnapshots,
  shopierOrders,
  shopierWebhookEvents,
  type AppRoleCode,
  type PokOrderStatus,
} from "~/server/db/schema";
import { buildOutboxNotificationStep } from "~/server/services/notificationService";
import { buildAuditLogStep, recordAuditLog, sha256Hex } from "~/server/services/security";
import {
  extractPokOrderCodeFromNote,
  getShopierApiClient,
  isHttpsWebhookRequest,
  parseDecimalMoneyToKurus,
  sanitizeShopierCheckoutUrl,
  validateShopierOrderResponse,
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
  if (!existing.checkoutUrl) {
    throw new Error("Mevcut siparişin ödeme bağlantısı eksik; yönetici incelemesi gerekiyor.");
  }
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
  if (requestKey && !/^[A-Za-z0-9._:-]{16,128}$/.test(requestKey)) {
    throw new Error("Sipariş isteği anahtarı geçersiz.");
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
  const shopierProductRef = product.shopierProductRef?.trim() || "";
  if (!checkoutUrl || !shopierProductRef) {
    throw new Error(
      "Bu paket için geçerli Shopier ürün kimliği (ID) veya ödeme sayfası bağlantısı yapılandırılmamıştır; sahte ödeme başlatılmaz.",
    );
  }

  const features = await db
    .select()
    .from(serviceFeatures)
    .where(eq(serviceFeatures.productId, product.id));

  const orderId = crypto.randomUUID();
  const orderCode = await adapter.assignNextOrderCode();
  const snapshotId = crypto.randomUUID();
  const nowMs = Date.now();
  const scopeJson = JSON.stringify({
    revisionLimit: product.revisionLimit,
    pageLimit: product.pageLimit,
    supportMinutes: product.supportMinutes,
    extraMinutesAmount: product.extraMinutesAmount,
    included: features.filter((f) => f.featureType === "included").map((f) => f.text),
    excluded: features.filter((f) => f.featureType === "excluded").map((f) => f.text),
  });

  try {
    await adapter.executeAtomic([
      {
        sql: `INSERT INTO service_product_snapshots
              (id, product_id, order_id, name, description, price_kurus, currency, vat_display_mode, scope_json, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          snapshotId,
          product.id,
          orderId,
          product.name,
          product.description,
          product.priceKurus,
          product.currency,
          product.vatDisplayMode,
          scopeJson,
          nowMs,
        ],
      },
      {
        sql: `INSERT INTO orders
              (id, order_code, customer_id, customer_code, customer_email_snapshot, status, fulfillment_status, match_status, total_amount_kurus, currency, request_idempotency_key, shopier_checkout_url_used, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, 'pending_payment', 'awaiting_payment', 'unmatched', ?, ?, ?, ?, ?, ?)`,
        params: [
          orderId,
          orderCode,
          params.customerId,
          params.customerCode,
          params.customerEmail.trim().toLowerCase(),
          product.priceKurus,
          product.currency,
          requestKey,
          checkoutUrl,
          nowMs,
          nowMs,
        ],
      },
      {
        sql: `INSERT INTO order_items
              (id, order_id, service_product_id, product_snapshot_id, quantity, unit_price_kurus, total_kurus, created_at)
              VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
        params: [
          crypto.randomUUID(),
          orderId,
          product.id,
          snapshotId,
          product.priceKurus,
          product.priceKurus,
          nowMs,
        ],
      },
      buildAuditLogStep({
        actorUserId: null,
        actorRole: "customer",
        action: "ORDER_CREATED",
        targetType: "order",
        targetId: orderId,
        description: `${orderCode} oluşturuldu (${product.name}, ${product.priceKurus} kuruş).`,
        details: {
          orderCode,
          customerCode: params.customerCode,
          productId: product.id,
          amountKurus: product.priceKurus,
        },
        request: params.request,
        nowMs,
      }),
    ]);
  } catch (err) {
    if (requestKey) {
      const winner = await getIdempotentOrderResult(db, requestKey, params.customerId, params.productId);
      if (winner) return winner;
    }
    throw err;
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
 * tekil ve atomik (`executeAtomic` + `uq_support_entitlements_pok_order` / `uq_projects_pok_order`)
 * hizmet hakkı ve/veya proje kaydı oluşturur. Otomatik tekrarlayan yenileme yapmaz.
 */
async function buildEntitlementGrantSteps(
  db: AppDatabase,
  params: {
    pokOrder: typeof orders.$inferSelect;
    shopierOrderBridgeId: string | null;
    actorUserId?: string | null;
    nowMs: number;
  },
): Promise<{ steps: AtomicSqlStep[]; grantedAny: boolean; corruptSnapshotError?: string }> {
  const { pokOrder, nowMs } = params;
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, pokOrder.id));
  if (items.length === 0) return { steps: [], grantedAny: false };

  const steps: AtomicSqlStep[] = [];
  let grantedAny = false;

  for (const item of items) {
    const [snap] = await db
      .select()
      .from(serviceProductSnapshots)
      .where(eq(serviceProductSnapshots.id, item.productSnapshotId))
      .limit(1);
    if (!snap) {
      return {
        steps: [],
        grantedAny: false,
        corruptSnapshotError: `${pokOrder.orderCode}: sipariş ürün snapshot kaydı bulunamadı.`,
      };
    }

    let parsedScope: unknown;
    try {
      parsedScope = JSON.parse(snap.scopeJson);
    } catch {
      return {
        steps: [],
        grantedAny: false,
        corruptSnapshotError: `${pokOrder.orderCode}: ürün snapshot scopeJson verisi bozuk.`,
      };
    }

    if (typeof parsedScope !== "object" || parsedScope === null || Array.isArray(parsedScope)) {
      return {
        steps: [],
        grantedAny: false,
        corruptSnapshotError: `${pokOrder.orderCode}: ürün snapshot kapsamı geçersiz biçimde.`,
      };
    }

    const scope = parsedScope as {
      supportMinutes?: number | null;
      extraMinutesAmount?: number | null;
      revisionLimit?: number | null;
      pageLimit?: number | null;
    };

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
      const isMonthly = (scope.supportMinutes ?? 0) > 0;
      const periodEndMs = isMonthly ? nowMs + 30 * 24 * 60 * 60 * 1000 : null;
      const subId = isMonthly && product ? crypto.randomUUID() : null;
      const entitlementId = crypto.randomUUID();
      const usageIdempotencyKey = `order-grant:${pokOrder.id}:${entitlementId}`;

      // Kısmı tekil indeks (`uq_support_entitlements_pok_order`) + idempotent alt sorgu:
      // Aynı sipariş için ikinci kez aktif hak kaydı oluşmasını hem SQL hem indeks seviyesinde önler.
      if (subId && product && periodEndMs !== null) {
        steps.push({
          sql: `INSERT INTO subscriptions
                (id, customer_id, product_id, last_order_id, period_start_utc, period_end_utc, status, created_at)
                SELECT ?, ?, ?, ?, ?, ?, 'active', ?
                WHERE NOT EXISTS (SELECT 1 FROM support_entitlements WHERE pok_order_id = ?)`,
          params: [
            subId,
            pokOrder.customerId,
            product.id,
            params.shopierOrderBridgeId,
            nowMs,
            periodEndMs,
            nowMs,
            pokOrder.id,
          ],
        });
      }

      steps.push(
        {
          sql: `INSERT INTO support_entitlements
                (id, customer_id, subscription_id, order_id, pok_order_id, total_minutes, used_minutes, valid_from_utc, valid_until_utc, granted_reason, granted_by_user_id, status)
                SELECT ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'active'
                WHERE NOT EXISTS (SELECT 1 FROM support_entitlements WHERE pok_order_id = ?)`,
          params: [
            entitlementId,
            pokOrder.customerId,
            subId,
            params.shopierOrderBridgeId,
            pokOrder.id,
            minutesToGrant,
            nowMs,
            periodEndMs,
            `${pokOrder.orderCode} doğrulandı`,
            params.actorUserId ?? null,
            pokOrder.id,
          ],
        },
        {
          sql: `INSERT INTO support_usage
                (id, entitlement_id, customer_id, session_id, idempotency_key, delta_minutes, reason_type, note, actor_user_id, created_at)
                SELECT ?, e.id, ?, NULL, ?, ?, ?, ?, ?, ?
                FROM support_entitlements e
                WHERE e.id = ?`,
          params: [
            crypto.randomUUID(),
            pokOrder.customerId,
            usageIdempotencyKey,
            minutesToGrant,
            isMonthly ? "monthly_package_activation" : "extra_package_activation",
            `${pokOrder.orderCode} ödemesi doğrulandı (+${minutesToGrant} dk).`,
            params.actorUserId ?? null,
            nowMs,
            entitlementId,
          ],
        },
      );
      grantedAny = true;
    }

    if (cat?.slug === "web_design") {
      const projectId = crypto.randomUUID();
      const projectCode = `PRJ-${new Date(nowMs).getUTCFullYear()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      steps.push(
        {
          sql: `INSERT INTO projects
                (id, project_code, customer_id, customer_code, order_id, pok_order_id, title, status, notes, created_at, updated_at)
                SELECT ?, ?, ?, ?, ?, ?, ?, 'brief_pending', 'Shopier ödemesi doğrulandıktan sonra otomatik başlatıldı.', ?, ?
                WHERE NOT EXISTS (SELECT 1 FROM projects WHERE pok_order_id = ?)`,
          params: [
            projectId,
            projectCode,
            pokOrder.customerId,
            pokOrder.customerCode,
            params.shopierOrderBridgeId,
            pokOrder.id,
            `${snap.name} (${pokOrder.orderCode})`,
            nowMs,
            nowMs,
            pokOrder.id,
          ],
        },
        {
          sql: `INSERT INTO project_status_history
                (id, project_id, from_status, to_status, changed_by_user_id, note, created_at)
                SELECT ?, p.id, NULL, 'brief_pending', ?, ?, ?
                FROM projects p
                WHERE p.id = ?`,
          params: [
            crypto.randomUUID(),
            params.actorUserId ?? null,
            `${pokOrder.orderCode} ödemesi doğrulandı; brief bekleniyor.`,
            nowMs,
            projectId,
          ],
        },
      );
      grantedAny = true;
    }
  }

  return { steps, grantedAny };
}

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

  const nowMs = Date.now();
  const built = await buildEntitlementGrantSteps(db, {
    pokOrder: order,
    shopierOrderBridgeId: params.shopierOrderBridgeId ?? null,
    actorUserId: params.actorUserId,
    nowMs,
  });

  if (built.corruptSnapshotError) {
    await recordAuditLog(db, {
      actorUserId: params.actorUserId ?? null,
      actorRole: params.actorUserId ? "admin" : "system",
      action: "ORDER_CORRUPT_SNAPSHOT_REVIEW_REQUIRED",
      targetType: "order",
      targetId: order.id,
      outcome: "failed",
      description: built.corruptSnapshotError,
    });
    throw new Error(built.corruptSnapshotError);
  }

  if (built.steps.length > 0) {
    const adapter = getAdapterForDb(db);
    await adapter.executeAtomic(built.steps);
  }

  return { granted: built.grantedAny, reason: "ok" as const };
}

async function buildShopierBridgeAndPaymentSteps(
  db: AppDatabase,
  params: {
    pokOrder: typeof orders.$inferSelect;
    shopierOrder: ShopierOrderRecord;
    verificationMethod: "webhook_hmac_and_api" | "admin_manual" | "api_recheck";
    nowMs: number;
  },
): Promise<{ bridgeId: string; steps: AtomicSqlStep[] }> {
  const { pokOrder, shopierOrder, nowMs } = params;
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

  const bridgeId = existingBridge?.id ?? crypto.randomUUID();
  const steps: AtomicSqlStep[] = [];

  if (!existingBridge) {
    steps.push({
      sql: `INSERT OR IGNORE INTO shopier_orders
            (id, order_code, customer_id, pok_order_id, product_snapshot_id, shopier_order_id, buyer_email, buyer_note, amount_kurus, currency, payment_status, fulfillment_status, created_at, paid_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?, ?)`,
      params: [
        bridgeId,
        pokOrder.orderCode,
        pokOrder.customerId,
        pokOrder.id,
        item.productSnapshotId,
        shopierOrder.id,
        buyerEmail,
        shopierOrder.note?.slice(0, 250) ?? null,
        pokOrder.totalAmountKurus,
        pokOrder.currency,
        shopierOrder.status ?? "unfulfilled",
        nowMs,
        nowMs,
      ],
    });
  }

  const idempotencyKey = `shopier-order:${shopierOrder.id}`;
  steps.push({
    sql: `INSERT OR IGNORE INTO payments
          (id, order_id, pok_order_id, provider, provider_payment_id, shopier_order_id, idempotency_key, amount_kurus, currency, verification_method, status, details_json, verified_at, created_at)
          VALUES (?, ?, ?, 'shopier', ?, ?, ?, ?, ?, ?, 'paid', ?, ?, ?)`,
    params: [
      crypto.randomUUID(),
      bridgeId,
      pokOrder.id,
      shopierOrder.id,
      shopierOrder.id,
      idempotencyKey,
      pokOrder.totalAmountKurus,
      pokOrder.currency,
      params.verificationMethod,
      JSON.stringify({
        shopierOrderId: shopierOrder.id,
        shopierFulfillmentStatus: shopierOrder.status,
        paymentMethod: shopierOrder.paymentMethod ?? null,
      }),
      nowMs,
      nowMs,
    ],
  });

  return { bridgeId, steps };
}

export interface WebhookProcessResult {
  httpStatus: number;
  ok: boolean;
  processingStatus:
    | "processed"
    | "duplicate"
    | "review_required"
    | "rejected"
    | "ignored";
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

  if (duplicate) {
    await db
      .update(shopierWebhookEvents)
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

  const webhookEventId = crypto.randomUUID();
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

  try {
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
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("UNIQUE") || msg.includes("delivery_key")) {
      return {
        httpStatus: 200,
        ok: true,
        processingStatus: "duplicate",
        message: "Eşzamanlı tekrarlanan webhook olayı idempotent olarak atlandı.",
      };
    }
    throw err;
  }

  const apiClient = params.apiClient ?? getShopierApiClient();

  if (isRefundEvent) {
    return handleRefundWebhookEvent(db, {
      webhookEventId,
      eventType,
      shopierOrderId,
      shopierRefundId,
      rawRefundData: data,
      apiClient,
      request: params.request,
    });
  }

  if (eventType === "order.created" || eventType === "order.fulfilled" || eventType === "order.addressUpdated") {
    return handleOrderWebhookEvent(db, {
      webhookEventId,
      eventType,
      shopierOrderId: shopierOrderId!,
      apiClient,
      request: params.request,
    });
  }

  await db
    .update(shopierWebhookEvents)
    .set({ processingStatus: "ignored", processedAt: new Date() })
    .where(eq(shopierWebhookEvents.id, webhookEventId));

  return {
    httpStatus: 200,
    ok: true,
    processingStatus: "ignored",
    message: `Desteklenen ancak sipariş akışı gerektirmeyen olay: ${eventType}`,
  };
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

  const schemaCheck = validateShopierOrderResponse(verifiedOrder, shopierOrderId);
  if (!schemaCheck.valid) {
    const reason = `${schemaCheck.reason ?? "Geçersiz Shopier sipariş yanıtı."} Yönetici incelemesine alındı.`;
    await db
      .update(shopierWebhookEvents)
      .set({ processingStatus: "review_required", errorReason: reason, processedAt: new Date() })
      .where(eq(shopierWebhookEvents.id, webhookEventId));
    await recordAuditLog(db, {
      actorRole: "system",
      action: "SHOPIER_ORDER_SCHEMA_VALIDATION_FAILED",
      targetType: "shopier_webhook_event",
      targetId: webhookEventId,
      outcome: "failed",
      description: reason,
      details: { requestedShopierOrderId: shopierOrderId, returnedId: verifiedOrder.id },
      request: params.request,
    });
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
    if (alreadyLinkedOrder.status === "cancelled" || alreadyLinkedOrder.status === "refunded") {
      const reason = `${alreadyLinkedOrder.orderCode} '${alreadyLinkedOrder.status}' durumunda olduğu için yeniden hak tanımlanmadı.`;
      await db
        .update(shopierWebhookEvents)
        .set({
          pokOrderId: alreadyLinkedOrder.id,
          processingStatus: "review_required",
          errorReason: reason,
          processedAt: new Date(),
        })
        .where(eq(shopierWebhookEvents.id, webhookEventId));
      return {
        httpStatus: 200,
        ok: true,
        processingStatus: "review_required",
        message: reason,
        pokOrderId: alreadyLinkedOrder.id,
      };
    }

    const nowMs = Date.now();
    const { bridgeId, steps: bridgeSteps } = await buildShopierBridgeAndPaymentSteps(db, {
      pokOrder: alreadyLinkedOrder,
      shopierOrder: verifiedOrder,
      verificationMethod: "webhook_hmac_and_api",
      nowMs,
    });
    const entitlementBuild = await buildEntitlementGrantSteps(db, {
      pokOrder: alreadyLinkedOrder,
      shopierOrderBridgeId: bridgeId,
      nowMs,
    });
    const adapter = getAdapterForDb(db);
    await adapter.executeAtomic([
      ...bridgeSteps,
      ...entitlementBuild.steps,
      {
        sql: `UPDATE shopier_webhook_events
              SET pok_order_id = ?, processing_status = 'processed', processed_at = ?
              WHERE id = ?`,
        params: [alreadyLinkedOrder.id, nowMs, webhookEventId],
      },
    ]);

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

  // Tüm güvenlik ve eşleştirme kontrolleri geçti -> Tek atomik birim içinde Paid + Payment + Hak aktivasyonu + Bildirim + Audit
  const nowMs = Date.now();
  const { bridgeId, steps: bridgeSteps } = await buildShopierBridgeAndPaymentSteps(db, {
    pokOrder,
    shopierOrder: verifiedOrder,
    verificationMethod: "webhook_hmac_and_api",
    nowMs,
  });

  const entitlementBuild = await buildEntitlementGrantSteps(db, {
    pokOrder,
    shopierOrderBridgeId: bridgeId,
    nowMs,
  });

  if (entitlementBuild.corruptSnapshotError) {
    const adapter = getAdapterForDb(db);
    await adapter.executeAtomic([
      {
        sql: `UPDATE orders
              SET status = 'review_required', match_status = 'review_required', review_reason = ?, updated_at = ?
              WHERE id = ?`,
        params: [entitlementBuild.corruptSnapshotError, nowMs, pokOrder.id],
      },
      {
        sql: `UPDATE shopier_webhook_events
              SET pok_order_id = ?, processing_status = 'review_required', error_reason = ?, sanitized_summary_json = ?, processed_at = ?
              WHERE id = ?`,
        params: [pokOrder.id, entitlementBuild.corruptSnapshotError, sanitizedSnapshot, nowMs, webhookEventId],
      },
      buildAuditLogStep({
        actorRole: "system",
        action: "ORDER_CORRUPT_SNAPSHOT_REVIEW_REQUIRED",
        targetType: "order",
        targetId: pokOrder.id,
        outcome: "failed",
        description: entitlementBuild.corruptSnapshotError,
        request: params.request,
        nowMs,
      }),
    ]);

    return {
      httpStatus: 200,
      ok: true,
      processingStatus: "review_required",
      message: entitlementBuild.corruptSnapshotError,
      pokOrderId: pokOrder.id,
    };
  }

  const [cust] = await db
    .select({ userId: customers.userId })
    .from(customers)
    .where(eq(customers.id, pokOrder.customerId))
    .limit(1);

  const adapter = getAdapterForDb(db);
  await adapter.executeAtomic([
    {
      sql: `UPDATE orders
            SET status = 'paid',
                fulfillment_status = ?,
                match_status = 'auto_matched',
                shopier_order_id = ?,
                paid_at = ?,
                review_reason = NULL,
                updated_at = ?
            WHERE id = ? AND status NOT IN ('cancelled', 'refunded')`,
      params: [
        verifiedOrder.status === "fulfilled" ? "fulfilled" : "in_progress",
        verifiedOrder.id,
        pokOrder.paidAt?.getTime() ?? nowMs,
        nowMs,
        pokOrder.id,
      ],
      minChanges: 1,
      conflictMessage: "Sipariş durumu eşzamanlı değiştiği için ödeme onayı geri alındı.",
    },
    ...bridgeSteps,
    ...entitlementBuild.steps,
    {
      sql: `UPDATE shopier_webhook_events
            SET pok_order_id = ?, processing_status = 'processed', sanitized_summary_json = ?, processed_at = ?
            WHERE id = ?`,
      params: [pokOrder.id, sanitizedSnapshot, nowMs, webhookEventId],
    },
    buildOutboxNotificationStep({
      userId: cust?.userId ?? null,
      channel: "internal_panel",
      templateKey: "order_paid",
      eventKey: `order:paid:${pokOrder.id}`,
      payload: {
        pokOrderId: pokOrder.id,
        orderCode: pokOrder.orderCode,
        amountKurus: pokOrder.totalAmountKurus,
      },
      nowMs,
    }),
    buildAuditLogStep({
      actorRole: "system",
      action: "SHOPIER_PAYMENT_VERIFIED_AUTO",
      targetType: "order",
      targetId: pokOrder.id,
      description: `${pokOrder.orderCode} <-> Shopier #${verifiedOrder.id} otomatik doğrulandı ve ödendi işaretlendi.`,
      details: { shopierOrderId: verifiedOrder.id, amountKurus: pokOrder.totalAmountKurus },
      request: params.request,
      nowMs,
    }),
  ]);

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

  const verifiedRefund =
    shopierRefundId && apiClient.isConfigured()
      ? await apiClient.fetchRefundById(shopierRefundId)
      : null;

  const refundOrderId = verifiedRefund?.orderId ?? params.shopierOrderId;
  const refundStatus = verifiedRefund?.status ?? String(params.rawRefundData.status || "");
  const refundCurrency = verifiedRefund?.currency ?? String(params.rawRefundData.currency || "TRY");
  const refundTotalKurus =
    parseDecimalMoneyToKurus(verifiedRefund?.total ?? (params.rawRefundData.total as string)) ?? 0;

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

  const nowMs = Date.now();
  let nextOrderStatus: PokOrderStatus = pokOrder.status;
  if (pokRefundStatus === "requested") {
    nextOrderStatus = "refund_pending";
  } else if (pokRefundStatus === "completed") {
    const allCompleted = await db
      .select()
      .from(refunds)
      .where(and(eq(refunds.pokOrderId, pokOrder.id), eq(refunds.status, "completed")));
    const priorRefunded = allCompleted
      .filter((r) => r.shopierRefundId !== shopierRefundId)
      .reduce((acc, r) => acc + r.amountKurus, 0);
    const totalRefunded = priorRefunded + refundTotalKurus;
    nextOrderStatus = totalRefunded >= pokOrder.totalAmountKurus ? "refunded" : "partially_refunded";
  }

  const refundSteps: AtomicSqlStep[] = [];
  if (!existingRefund) {
    refundSteps.push({
      sql: `INSERT INTO refunds
            (id, payment_id, order_id, pok_order_id, shopier_refund_id, shopier_order_id, amount_kurus, currency, reason, shopier_status, status, created_at, completed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        crypto.randomUUID(),
        paymentRow.id,
        paymentRow.orderId,
        pokOrder.id,
        shopierRefundId,
        refundOrderId,
        refundTotalKurus,
        refundCurrency,
        verifiedRefund?.note ?? (params.rawRefundData.note as string) ?? "Shopier iade bildirimi",
        refundStatus || null,
        pokRefundStatus,
        nowMs,
        pokRefundStatus === "completed" ? nowMs : null,
      ],
    });
  } else {
    refundSteps.push({
      sql: `UPDATE refunds
            SET shopier_status = ?, status = ?, completed_at = ?
            WHERE id = ?`,
      params: [
        refundStatus || existingRefund.shopierStatus,
        pokRefundStatus,
        pokRefundStatus === "completed" ? existingRefund.completedAt?.getTime() ?? nowMs : null,
        existingRefund.id,
      ],
    });
  }

  refundSteps.push({
    sql: `UPDATE orders SET status = ?, updated_at = ? WHERE id = ?`,
    params: [nextOrderStatus, nowMs, pokOrder.id],
  });

  // Tam iade durumunda aktif haklar iptal edilir; kullanılmış destek dakikaları veya proje teslim
  // geçmişi kesinlikle silinmez / gelişigüzel geri çevrilmez. Kısmi iadede haklar incelemeye bırakılır.
  if (nextOrderStatus === "refunded") {
    refundSteps.push(
      {
        sql: `UPDATE subscriptions
              SET status = 'cancelled'
              WHERE status = 'active'
                AND id IN (SELECT subscription_id FROM support_entitlements WHERE pok_order_id = ? AND subscription_id IS NOT NULL)`,
        params: [pokOrder.id],
      },
      {
        sql: `UPDATE support_entitlements
              SET status = 'revoked'
              WHERE pok_order_id = ? AND status = 'active'`,
        params: [pokOrder.id],
      },
    );
  }

  const [cust] = await db
    .select({ userId: customers.userId })
    .from(customers)
    .where(eq(customers.id, pokOrder.customerId))
    .limit(1);

  refundSteps.push(
    {
      sql: `UPDATE shopier_webhook_events
            SET pok_order_id = ?, processing_status = 'processed', processed_at = ?
            WHERE id = ?`,
      params: [pokOrder.id, nowMs, webhookEventId],
    },
    buildOutboxNotificationStep({
      userId: cust?.userId ?? null,
      channel: "internal_panel",
      templateKey: "order_refund_updated",
      eventKey: `order:refund:${shopierRefundId}:${nextOrderStatus}`,
      payload: { pokOrderId: pokOrder.id, nextOrderStatus, refundTotalKurus },
      nowMs,
    }),
    buildAuditLogStep({
      actorRole: "system",
      action:
        nextOrderStatus === "partially_refunded"
          ? "ORDER_PARTIAL_REFUND_REVIEW"
          : "SHOPIER_REFUND_EVENT_PROCESSED",
      targetType: "order",
      targetId: pokOrder.id,
      description: `${pokOrder.orderCode} iade olayı (${params.eventType} / ${refundStatus}) -> ${nextOrderStatus}`,
      details: { shopierRefundId, shopierOrderId: refundOrderId, refundTotalKurus, nextOrderStatus },
      request: params.request,
      nowMs,
    }),
  );

  const adapter = getAdapterForDb(db);
  await adapter.executeAtomic(refundSteps);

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
    atomicOptions?: AtomicExecutionOptions;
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
    atomicOptions?: AtomicExecutionOptions;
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

  const nowMs = Date.now();
  const { bridgeId, steps: bridgeSteps } = await buildShopierBridgeAndPaymentSteps(db, {
    pokOrder,
    shopierOrder: verifiedOrder,
    verificationMethod: "admin_manual",
    nowMs,
  });

  const entitlementBuild = await buildEntitlementGrantSteps(db, {
    pokOrder,
    shopierOrderBridgeId: bridgeId,
    actorUserId: params.actorUserId,
    nowMs,
  });

  if (entitlementBuild.corruptSnapshotError) {
    throw new Error(entitlementBuild.corruptSnapshotError);
  }

  const [cust] = await db
    .select({ userId: customers.userId })
    .from(customers)
    .where(eq(customers.id, pokOrder.customerId))
    .limit(1);

  const manualSteps: AtomicSqlStep[] = [
    {
      sql: `UPDATE orders
            SET status = 'paid',
                fulfillment_status = ?,
                match_status = 'manual_matched',
                shopier_order_id = ?,
                paid_at = ?,
                review_reason = ?,
                review_evidence_ref = ?,
                reviewed_by_user_id = ?,
                reviewed_at = ?,
                updated_at = ?
            WHERE id = ? AND status NOT IN ('cancelled', 'refunded')`,
      params: [
        verifiedOrder.status === "fulfilled" ? "fulfilled" : "in_progress",
        verifiedOrder.id,
        pokOrder.paidAt?.getTime() ?? nowMs,
        reason,
        evidenceRef,
        params.actorUserId,
        nowMs,
        nowMs,
        pokOrder.id,
      ],
      minChanges: 1,
      conflictMessage: "Sipariş durumu eşzamanlı değiştiği için manuel onay geri alındı.",
    },
    ...bridgeSteps,
    ...entitlementBuild.steps,
  ];

  if (params.webhookEventId) {
    manualSteps.push({
      sql: `UPDATE shopier_webhook_events
            SET pok_order_id = ?, processing_status = 'processed', error_reason = ?, processed_at = ?
            WHERE id = ?`,
      params: [pokOrder.id, `Yönetici manuel eşleştirmesi: ${reason}`, nowMs, params.webhookEventId],
    });
  }

  manualSteps.push(
    buildOutboxNotificationStep({
      userId: cust?.userId ?? null,
      channel: "internal_panel",
      templateKey: "order_paid",
      eventKey: `order:paid:${pokOrder.id}`,
      payload: {
        pokOrderId: pokOrder.id,
        orderCode: pokOrder.orderCode,
        amountKurus: pokOrder.totalAmountKurus,
      },
      nowMs,
    }),
    buildAuditLogStep({
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      action: "ADMIN_MANUAL_ORDER_VERIFIED",
      targetType: "order",
      targetId: pokOrder.id,
      description: `${pokOrder.orderCode} <-> Shopier #${shopierOrderId} yönetici tarafından doğrulandı.`,
      details: { shopierOrderId, evidenceRef, reason, amountKurus: pokOrder.totalAmountKurus },
      request: params.request,
      nowMs,
    }),
  );

  const adapter = getAdapterForDb(db);
  await adapter.executeAtomic(manualSteps, params.atomicOptions);

  return { orderCode: pokOrder.orderCode, shopierOrderId };
}
