import { Buffer } from "node:buffer";
import { createHmac, timingSafeEqual } from "node:crypto";
import { readServerSecret } from "~/server/runtime/requestContext";

export interface ShopierRuntimeConfig {
  patConfigured: boolean;
  webhookTokenConfigured: boolean;
  apiBaseUrl: string;
  enforceHttps: boolean;
}

export interface ShopierOrderLineItem {
  productId: string;
  title: string;
  type?: string;
  quantity: number;
  price?: string;
  total?: string;
}

export interface ShopierOrderRecord {
  id: string;
  status: "fulfilled" | "unfulfilled" | string;
  paymentStatus: "paid" | "unpaid" | string;
  currency: string;
  paymentMethod?: string;
  installments?: boolean;
  dateCreated?: string;
  totals: {
    subtotal?: string;
    shipping?: string;
    discount?: string;
    total: string;
  };
  shippingInfo?: {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
  };
  billingInfo?: {
    email?: string;
  };
  note?: string | null;
  lineItems: ShopierOrderLineItem[];
}

export interface ShopierRefundRecord {
  id: string;
  status: "waiting" | "failed" | "succeeded" | string;
  orderId: string;
  dateCreated?: string;
  dateRefunded?: string | null;
  currency: string;
  total: string;
  note?: string | null;
}

export interface ShopierEndpointProbe {
  ok: boolean;
  status: number | null;
  errorCode: string | null;
}

export type SingleOrderVerificationStatus =
  | "untested"
  | "pending_no_real_order"
  | "verified"
  | "failed";

export interface ShopierConnectionCheckResult {
  configured: boolean;
  authOk: boolean;
  ok: boolean;
  catalogApiReady: boolean;
  ordersListReady: boolean;
  singleOrderEndpointReady: boolean;
  singleOrderVerificationStatus: SingleOrderVerificationStatus;
  singleOrderFieldsValid: boolean;
  pokOrderMatchingVerified: boolean;
  paymentVerificationReady: boolean;
  webhookReadReady: boolean;
  ordersRead: ShopierEndpointProbe;
  webhooksRead: ShopierEndpointProbe & { count: number };
  productsRead: ShopierEndpointProbe;
  shopOwnerRead: ShopierEndpointProbe;
  ordersStatus: number | null;
  webhooksStatus: number | null;
  productsStatus: number | null;
  shopOwnerStatus: number | null;
  webhookCount: number;
  checkedAtIso: string;
  message: string;
}

export interface IShopierApiClient {
  isConfigured(): boolean;
  fetchOrderById(orderId: string): Promise<ShopierOrderRecord | null>;
  listOrders(params?: { limit?: number }): Promise<ShopierOrderRecord[]>;
  fetchRefundById(refundId: string): Promise<ShopierRefundRecord | null>;
  checkConnectionReadOnly(): Promise<ShopierConnectionCheckResult>;
}

/**
 * Kayan noktalı sayı kaynaklı kuruş hatalarını önlemek için string/decimal tutarı
 * doğrudan tam sayı kuruşa çevirir ("9500.50" -> 950050).
 */
export function parseDecimalMoneyToKurus(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  const raw = String(input).trim().replace(/\s+/g, "").replace(",", ".");
  if (!raw) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const [wholePart, fracPart = ""] = raw.split(".");
  const whole = Number.parseInt(wholePart, 10);
  const frac = Number.parseInt(fracPart.padEnd(2, "0"), 10);
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(frac)) return null;
  return whole * 100 + frac;
}

/**
 * Yalnızca açık HTTPS Shopier checkout bağlantılarını kabul eder.
 */
export function sanitizeShopierCheckoutUrl(input: string | null | undefined): string | null {
  const trimmed = (input ?? "").trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== "shopier.com" && !host.endsWith(".shopier.com")) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getShopierConfig(): ShopierRuntimeConfig {
  const apiBaseUrl = (
    readServerSecret("SHOPIER_API_BASE_URL") || "https://api.shopier.com/v1"
  ).replace(/\/+$/, "");
  const enforceHttps = readServerSecret("SHOPIER_WEBHOOK_ENFORCE_HTTPS") !== "false";
  return {
    patConfigured: Boolean(readServerSecret("SHOPIER_PAT")?.trim()),
    webhookTokenConfigured: Boolean(readServerSecret("SHOPIER_WEBHOOK_TOKEN")?.trim()),
    apiBaseUrl,
    enforceHttps,
  };
}

export function getShopierWebhookToken(): string | null {
  const token = readServerSecret("SHOPIER_WEBHOOK_TOKEN")?.trim();
  return token ? token : null;
}

/**
 * Webhook isteğinin HTTPS üzerinden geldiğini kontrol eder.
 * Yalnızca `SHOPIER_WEBHOOK_ENFORCE_HTTPS=false` ayarıyla yerel geliştirme testine izin verilir.
 */
export function isHttpsWebhookRequest(request: Request): boolean {
  const { enforceHttps } = getShopierConfig();
  if (!enforceHttps) return true;
  const protoHeader = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (protoHeader === "https") return true;
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Shopier webhook `Shopier-Signature` başlığını ham gövde ve webhook token ile
 * HMAC-SHA256 + sabit zamanlı karşılaştırma (`timingSafeEqual`) kullanarak doğrular.
 */
export function verifyShopierWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookToken: string,
): boolean {
  if (!signatureHeader || !webhookToken) return false;
  const normalizedReceived = signatureHeader.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalizedReceived)) {
    return false;
  }
  const computedHex = createHmac("sha256", webhookToken).update(rawBody, "utf8").digest("hex");
  const receivedBuf = Buffer.from(normalizedReceived, "utf8");
  const computedBuf = Buffer.from(computedHex, "utf8");
  if (receivedBuf.length !== computedBuf.length) return false;
  return timingSafeEqual(receivedBuf, computedBuf);
}

/**
 * Test / fixture amaçlı Shopier-Signature üretimi (yalnızca testlerde kullanılır).
 */
export function computeShopierWebhookSignature(rawBody: string, webhookToken: string): string {
  return createHmac("sha256", webhookToken).update(rawBody, "utf8").digest("hex");
}

const VALID_SHOPIER_PAYMENT_STATUSES = new Set([
  "paid",
  "unpaid",
  "pending",
  "refunded",
  "partially_refunded",
  "failed",
  "cancelled",
]);

/**
 * Tekil Shopier sipariş yanıtının (GET /orders/{id}) temel şema ve tutarlılık doğrulaması.
 * Eksik, boş, yanlış ID veya geçersiz tutar/para birimi içeren yanıtları reddeder.
 */
export function validateShopierOrderResponse(
  order: ShopierOrderRecord | null | undefined,
  expectedOrderId: string,
): { valid: boolean; reason?: string; totalKurus?: number } {
  if (!order || typeof order !== "object") {
    return { valid: false, reason: "Shopier sipariş yanıtı boş veya geçersiz." };
  }
  const returnedId = String(order.id ?? "").trim();
  const expectedId = String(expectedOrderId).trim();
  if (!returnedId || returnedId !== expectedId) {
    return {
      valid: false,
      reason: `Shopier sipariş ID uyuşmazlığı (istenen: ${expectedId}, dönen: ${returnedId || "boş"}).`,
    };
  }
  const status = String(order.paymentStatus ?? "").trim();
  if (!VALID_SHOPIER_PAYMENT_STATUSES.has(status)) {
    return {
      valid: false,
      reason: `Geçersiz veya bilinmeyen Shopier paymentStatus değeri: '${status || "boş"}'.`,
    };
  }
  const currency = String(order.currency ?? "").trim();
  if (!/^[A-Z]{3}$/.test(currency)) {
    return {
      valid: false,
      reason: `Geçersiz para birimi değeri: '${currency || "boş"}'.`,
    };
  }
  const totalKurus = parseDecimalMoneyToKurus(order.totals?.total);
  if (totalKurus === null || totalKurus <= 0) {
    return {
      valid: false,
      reason: `Geçersiz veya sıfır/negatif sipariş tutarı: '${order.totals?.total ?? "boş"}'.`,
    };
  }
  if (!Array.isArray(order.lineItems) || order.lineItems.length === 0) {
    return {
      valid: false,
      reason: "Shopier siparişinde lineItems dizisi boş veya eksik.",
    };
  }
  return { valid: true, totalKurus };
}

/**
 * Sipariş notundan benzersiz POK sipariş referansını (`ORD-YYYY-000001`) ayıklar.
 * Birden fazla farklı sipariş kodu yazılmışsa belirsiz sayar.
 */
export function extractPokOrderCodeFromNote(note: string | null | undefined): {
  code: string | null;
  ambiguous: boolean;
} {
  if (!note) return { code: null, ambiguous: false };
  const matches = note.toUpperCase().match(/\bORD-\d{4}-\d{6}\b/g);
  if (!matches || matches.length === 0) return { code: null, ambiguous: false };
  const unique = Array.from(new Set(matches));
  if (unique.length > 1) return { code: null, ambiguous: true };
  return { code: unique[0]!, ambiguous: false };
}

class RestShopierApiClient implements IShopierApiClient {
  private getPat(): string | null {
    const pat = readServerSecret("SHOPIER_PAT")?.trim();
    return pat ? pat : null;
  }

  isConfigured(): boolean {
    return Boolean(this.getPat());
  }

  private async requestJson<T>(path: string): Promise<T | null> {
    const pat = this.getPat();
    if (!pat) return null;

    const { apiBaseUrl } = getShopierConfig();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const response = await fetch(`${apiBaseUrl}${path}`, {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${pat}`,
        },
        signal: controller.signal,
      });
      if (!response.ok) return null;
      return (await response.json()) as T;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  fetchOrderById(orderId: string): Promise<ShopierOrderRecord | null> {
    return this.requestJson<ShopierOrderRecord>(`/orders/${encodeURIComponent(orderId)}`);
  }

  async listOrders(params?: { limit?: number }): Promise<ShopierOrderRecord[]> {
    const limit = Math.min(50, Math.max(1, params?.limit ?? 20));
    const list = await this.requestJson<ShopierOrderRecord[]>(`/orders?limit=${limit}`);
    return Array.isArray(list) ? list : [];
  }

  fetchRefundById(refundId: string): Promise<ShopierRefundRecord | null> {
    return this.requestJson<ShopierRefundRecord>(`/refunds/${encodeURIComponent(refundId)}`);
  }

  async checkConnectionReadOnly(): Promise<ShopierConnectionCheckResult> {
    const pat = this.getPat();
    const checkedAtIso = new Date().toISOString();
    if (!pat) {
      return {
        configured: false,
        authOk: false,
        ok: false,
        catalogApiReady: false,
        ordersListReady: false,
        singleOrderEndpointReady: false,
        singleOrderVerificationStatus: "untested",
        singleOrderFieldsValid: false,
        pokOrderMatchingVerified: false,
        paymentVerificationReady: false,
        webhookReadReady: false,
        ordersRead: { ok: false, status: null, errorCode: "PAT_MISSING" },
        webhooksRead: { ok: false, status: null, errorCode: "PAT_MISSING", count: 0 },
        productsRead: { ok: false, status: null, errorCode: "PAT_MISSING" },
        shopOwnerRead: { ok: false, status: null, errorCode: "PAT_MISSING" },
        ordersStatus: null,
        webhooksStatus: null,
        productsStatus: null,
        shopOwnerStatus: null,
        webhookCount: 0,
        checkedAtIso,
        message: "SHOPIER_PAT tanımlı olmadığı için bağlantı kontrolü yapılamadı.",
      };
    }

    const { apiBaseUrl } = getShopierConfig();
    const probe = async (
      path: string,
    ): Promise<ShopierEndpointProbe & { count: number }> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(`${apiBaseUrl}${path}`, {
          method: "GET",
          headers: { Accept: "application/json", Authorization: `Bearer ${pat}` },
          signal: controller.signal,
        });
        let count = 0;
        let errorCode: string | null = null;
        const rawText = await res.text();
        try {
          const data = JSON.parse(rawText) as unknown;
          if (res.ok && Array.isArray(data)) {
            count = data.length;
          } else if (!res.ok && data && typeof data === "object" && !Array.isArray(data)) {
            const errField = (data as Record<string, unknown>).error;
            if (typeof errField === "string" && /^[a-zA-Z0-9_-]{2,40}$/.test(errField)) {
              errorCode = errField;
            }
          }
        } catch {
          // JSON olmayan gövdeler güvenli biçimde yoksayılır; kişisel veri loglanmaz.
        }
        if (!res.ok && !errorCode) {
          errorCode = `HTTP_${res.status}`;
        }
        return { ok: res.status === 200, status: res.status, errorCode, count };
      } catch {
        return { ok: false, status: 0, errorCode: "NETWORK_OR_TIMEOUT", count: 0 };
      } finally {
        clearTimeout(timer);
      }
    };

    // Not: `/shop/owner` yanıtından kişisel veri (ad, soyad, banka, iletişim) KESİNLİKLE okunmaz/saklanmaz;
    // ayrıca rastgele üçüncü kişi siparişleri POK test siparişi gibi okunmaz.
    const [ordersRes, webhooksRes, productsRes, shopOwnerRes] = await Promise.all([
      probe("/orders?limit=1"),
      probe("/webhooks"),
      probe("/products?limit=1"),
      probe("/shop/owner"),
    ]);

    const authOk =
      ordersRes.ok || webhooksRes.ok || productsRes.ok || shopOwnerRes.ok;
    const ordersListReady = authOk && ordersRes.ok;
    // Tekil sipariş endpoint'i ve POK eşleştirmesi, rastgele siparişlerle değil yalnızca gerçek bir POK test siparişiyle doğrulanır.
    const singleOrderVerificationStatus: SingleOrderVerificationStatus = ordersRes.ok
      ? "pending_no_real_order"
      : ordersRes.status !== null
        ? "failed"
        : "untested";
    const singleOrderEndpointReady = false;
    const singleOrderFieldsValid = false;
    const pokOrderMatchingVerified = false;
    const paymentVerificationReady = false;
    const fullyReady =
      authOk && ordersRes.ok && webhooksRes.ok && productsRes.ok && shopOwnerRes.ok;

    let message: string;
    if (fullyReady) {
      message = `Shopier REST API v1 tüm salt-okunur uçları doğrulandı (orders: 200, webhooks: 200 [kayıt: ${webhooksRes.count}], products: 200, shop/owner: 200).`;
    } else if (authOk) {
      message = `Shopier API kimlik doğrulaması kısmi başarılı; ancak tüm yetkiler hazır değil (orders: ${ordersRes.status}, webhooks: ${webhooksRes.status}, products: ${productsRes.status}${productsRes.errorCode ? ` [${productsRes.errorCode}]` : ""}, shop/owner: ${shopOwnerRes.status}).`;
    } else {
      message = `Shopier API kimlik doğrulaması başarısız (orders: ${ordersRes.status}, webhooks: ${webhooksRes.status}, products: ${productsRes.status}, shop/owner: ${shopOwnerRes.status}).`;
    }

    return {
      configured: true,
      authOk,
      ok: fullyReady,
      catalogApiReady: productsRes.ok,
      ordersListReady,
      singleOrderEndpointReady,
      singleOrderVerificationStatus,
      singleOrderFieldsValid,
      pokOrderMatchingVerified,
      paymentVerificationReady,
      webhookReadReady: authOk && webhooksRes.ok,
      ordersRead: { ok: ordersRes.ok, status: ordersRes.status, errorCode: ordersRes.errorCode },
      webhooksRead: webhooksRes,
      productsRead: { ok: productsRes.ok, status: productsRes.status, errorCode: productsRes.errorCode },
      shopOwnerRead: {
        ok: shopOwnerRes.ok,
        status: shopOwnerRes.status,
        errorCode: shopOwnerRes.errorCode,
      },
      ordersStatus: ordersRes.status,
      webhooksStatus: webhooksRes.status,
      productsStatus: productsRes.status,
      shopOwnerStatus: shopOwnerRes.status,
      webhookCount: webhooksRes.count,
      checkedAtIso,
      message,
    };
  }
}

let customTestApiClient: IShopierApiClient | null = null;

export function getShopierApiClient(): IShopierApiClient {
  return customTestApiClient ?? new RestShopierApiClient();
}

export function setShopierApiClientForTests(client: IShopierApiClient | null): void {
  customTestApiClient = client;
}
