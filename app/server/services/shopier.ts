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

export interface ShopierConnectionCheckResult {
  configured: boolean;
  ok: boolean;
  ordersStatus: number | null;
  webhooksStatus: number | null;
  productsStatus: number | null;
  webhookCount: number;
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
    if (!pat) {
      return {
        configured: false,
        ok: false,
        ordersStatus: null,
        webhooksStatus: null,
        productsStatus: null,
        webhookCount: 0,
        message: "SHOPIER_PAT tanımlı olmadığı için bağlantı kontrolü yapılamadı.",
      };
    }

    const { apiBaseUrl } = getShopierConfig();
    const probe = async (path: string) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(`${apiBaseUrl}${path}`, {
          method: "GET",
          headers: { Accept: "application/json", Authorization: `Bearer ${pat}` },
          signal: controller.signal,
        });
        let count = 0;
        if (res.ok) {
          const data = (await res.json()) as unknown;
          if (Array.isArray(data)) count = data.length;
        }
        return { status: res.status, count };
      } catch {
        return { status: 0, count: 0 };
      } finally {
        clearTimeout(timer);
      }
    };

    const [ordersRes, webhooksRes, productsRes] = await Promise.all([
      probe("/orders?limit=1"),
      probe("/webhooks"),
      probe("/products?limit=1"),
    ]);

    const ok = ordersRes.status === 200 && webhooksRes.status === 200;
    return {
      configured: true,
      ok,
      ordersStatus: ordersRes.status,
      webhooksStatus: webhooksRes.status,
      productsStatus: productsRes.status,
      webhookCount: webhooksRes.count,
      message: ok
        ? `Shopier REST API v1 salt-okunur bağlantısı doğrulandı (orders: ${ordersRes.status}, webhooks: ${webhooksRes.status}, kayıtlı webhook: ${webhooksRes.count}, products: ${productsRes.status}).`
        : `Shopier API bağlantısı kısmi veya başarısız (orders: ${ordersRes.status}, webhooks: ${webhooksRes.status}, products: ${productsRes.status}).`,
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
