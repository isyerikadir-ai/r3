// @vitest-environment node
import Database from "better-sqlite3";
import { drizzle as drizzleBetterSqlite } from "drizzle-orm/better-sqlite3";
import { migrate as migrateBetterSqlite } from "drizzle-orm/better-sqlite3/migrator";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { ensureInitialAdminAccount } from "~/server/auth/adminSeed";
import { resetAuthCacheForTests } from "~/server/auth/auth";
import {
  createDatabaseBundle,
  getLocalDatabase,
  resetLocalDatabaseForTests,
} from "~/server/db/client";
import {
  auditLogs,
  customers,
  orders,
  payments,
  refunds,
  serviceCategories,
  serviceProducts,
  shopierWebhookEvents,
  subscriptions,
  supportEntitlements,
  users,
} from "~/server/db/schema";
import { changeUserRoleByAdmin } from "~/server/repositories/customerRepository";
import {
  adminVerifyAndLinkOrderManual,
  cancelOrderByCustomer,
  createPokOrderForCustomer,
  getCustomerOrderDetail,
  getCustomerOrders,
  startCheckoutOnExistingOrder,
} from "~/server/repositories/orderRepository";
import { createServiceProduct } from "~/server/repositories/packageRepository";
import { getLocalEmailProvider } from "~/server/services/localEmail.node";
import {
  computeShopierWebhookSignature,
  parseDecimalMoneyToKurus,
  setShopierApiClientForTests,
  type IShopierApiClient,
  type ShopierOrderRecord,
  type ShopierRefundRecord,
} from "~/server/services/shopier";
import { action as webhookAction } from "~/routes/api.webhooks.shopier";
import { action as girisAction } from "~/routes/giris";
import { action as kayitAction } from "~/routes/kayit";
import { loader as verifyLoader } from "~/routes/eposta-dogrula";
import { action as paketlerAction } from "~/routes/paketler";
import {
  action as panelOrderDetailAction,
  loader as panelOrderDetailLoader,
} from "~/routes/panel.siparis-detay";
import { loader as yonetimSiparislerLoader } from "~/routes/yonetim.siparisler";
import {
  action as yonetimShopierAction,
  loader as yonetimShopierLoader,
} from "~/routes/yonetim.shopier-odemeleri";
import { loader as yonetimIadeLoader } from "~/routes/yonetim.iptal-iadeler";

let tempDir: string;
let dbFile: string;

const WEBHOOK_TEST_SECRET = "test_shopier_webhook_hmac_secret_2026";

function makePostRequest(url: string, fields: Record<string, string>, cookie?: string) {
  const form = new URLSearchParams(fields);
  const headers = new Headers({
    Origin: "http://localhost:5173",
    "Content-Type": "application/x-www-form-urlencoded",
  });
  if (cookie) headers.set("Cookie", cookie);
  return new Request(url, {
    method: "POST",
    headers,
    body: form.toString(),
  });
}

function makeWebhookRequest(
  rawBody: string,
  opts?: { signature?: string | null; https?: boolean },
) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (opts?.signature !== null) {
    headers.set(
      "Shopier-Signature",
      opts?.signature ?? computeShopierWebhookSignature(rawBody, WEBHOOK_TEST_SECRET),
    );
  }
  const url =
    opts?.https === false
      ? "http://pok.com.tr/api/webhooks/shopier"
      : "https://pok.com.tr/api/webhooks/shopier";
  return new Request(url, {
    method: "POST",
    headers,
    body: rawBody,
  });
}

function extractCookieHeader(res: Response): string {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const joined = raw.length > 0 ? raw : [res.headers.get("set-cookie") ?? ""];
  return joined
    .filter(Boolean)
    .map((c) => c.split(";")[0])
    .join("; ");
}

async function registerVerifyAndLogin(email: string, password = "GucluSifre123!") {
  await kayitAction({
    request: makePostRequest("http://localhost:5173/kayit", {
      intent: "register",
      firstName: email.split("@")[0] ?? "Test",
      lastName: "Müşteri",
      email,
      password,
      passwordConfirm: password,
      kvkkAck: "on",
      termsAccepted: "on",
    }),
    params: {},
    context: {},
    unstable_pattern: "/kayit",
  } as never);

  const sent = getLocalEmailProvider()
    .getSentEmails()
    .filter((e) => e.to === email && e.templateKey === "email_verification");
  const token = new URL(sent[sent.length - 1]!.actionUrl).searchParams.get("token")!;
  await verifyLoader({
    request: new Request(`http://localhost:5173/eposta-dogrula?token=${encodeURIComponent(token)}`),
    params: {},
    context: {},
    unstable_pattern: "/eposta-dogrula",
  } as never);

  const loginRes = (await girisAction({
    request: makePostRequest("http://localhost:5173/giris", {
      intent: "login",
      email,
      password,
    }),
    params: {},
    context: {},
    unstable_pattern: "/giris",
  } as never)) as Response;

  return extractCookieHeader(loginRes);
}

class FixtureShopierClient implements IShopierApiClient {
  configured = true;
  ordersMap = new Map<string, ShopierOrderRecord>();
  refundsMap = new Map<string, ShopierRefundRecord>();

  isConfigured() {
    return this.configured;
  }

  async fetchOrderById(id: string) {
    return this.ordersMap.get(id) ?? null;
  }

  async listOrders() {
    return Array.from(this.ordersMap.values());
  }

  async fetchRefundById(id: string) {
    return this.refundsMap.get(id) ?? null;
  }

  async checkConnectionReadOnly() {
    return {
      configured: this.configured,
      authOk: this.configured,
      ok: this.configured,
      catalogApiReady: this.configured,
      ordersListReady: this.configured,
      singleOrderEndpointReady: this.configured,
      singleOrderVerificationStatus: this.configured ? ("verified" as const) : ("untested" as const),
      singleOrderFieldsValid: this.configured,
      pokOrderMatchingVerified: this.configured,
      paymentVerificationReady: this.configured,
      webhookReadReady: this.configured,
      ordersRead: { ok: this.configured, status: this.configured ? 200 : null, errorCode: null },
      webhooksRead: {
        ok: this.configured,
        status: this.configured ? 200 : null,
        errorCode: null,
        count: 0,
      },
      productsRead: { ok: this.configured, status: this.configured ? 200 : null, errorCode: null },
      shopOwnerRead: { ok: this.configured, status: this.configured ? 200 : null, errorCode: null },
      ordersStatus: this.configured ? 200 : null,
      webhooksStatus: this.configured ? 200 : null,
      productsStatus: this.configured ? 200 : null,
      shopOwnerStatus: this.configured ? 200 : null,
      webhookCount: 0,
      checkedAtIso: new Date().toISOString(),
      message: this.configured ? "Fixture OK" : "Not configured",
    };
  }
}

describe("POK Aşama 5 — Shopier Entegrasyonu, Sipariş, Webhook Güvenliği ve Eşleştirme Testleri", () => {
  let apiFixture: FixtureShopierClient;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "pok-stage5-test-"));
    dbFile = join(tempDir, "stage5.sqlite");
    process.env.POK_DB_PATH = dbFile;
    process.env.BETTER_AUTH_URL = "http://localhost:5173";
    process.env.SHOPIER_WEBHOOK_TOKEN = WEBHOOK_TEST_SECRET;
    process.env.SHOPIER_WEBHOOK_ENFORCE_HTTPS = "true";
    delete process.env.BETTER_AUTH_SECRET;
    resetAuthCacheForTests();
    resetLocalDatabaseForTests();
    getLocalEmailProvider().clear();
    getLocalEmailProvider().setSimulateFailure(false);
    apiFixture = new FixtureShopierClient();
    setShopierApiClientForTests(apiFixture);
  });

  afterEach(() => {
    setShopierApiClientForTests(null);
    resetAuthCacheForTests();
    resetLocalDatabaseForTests();
    getLocalEmailProvider().clear();
    rmSync(tempDir, { recursive: true, force: true });
    delete process.env.POK_DB_PATH;
    delete process.env.SHOPIER_WEBHOOK_TOKEN;
    delete process.env.SHOPIER_WEBHOOK_ENFORCE_HTTPS;
  });

  it("1-5. Oturumsuz sipariş engeli, IDOR, istemci fiyat manipülasyonu engeli, pasif ve bağlantısız ürün koruması", async () => {
    const { adapter, db } = getLocalDatabase();
    const adminSeed = await ensureInitialAdminAccount({
      adapter,
      email: "admin5@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "POK",
      lastName: "Admin",
    });

    const [supportCat] = await db
      .select()
      .from(serviceCategories)
      .where(eq(serviceCategories.slug, "support_monthly"));

    const activePkgId = await createServiceProduct(
      db,
      {
        categoryId: supportCat!.id,
        slug: "aylik-destek-120",
        name: "Aylık Teknik Destek (120 Dk)",
        description: "AnyDesk uzaktan destek paketi.",
        priceKurus: 250050,
        currency: "TRY",
        vatDisplayMode: "included",
        revisionLimit: null,
        pageLimit: null,
        supportMinutes: 120,
        extraMinutesAmount: null,
        shopierProductRef: "SHP-120",
        shopierCheckoutUrl: "https://www.shopier.com/1200001",
        isActive: true,
        includedFeatures: ["120 dk uzaktan destek"],
        excludedFeatures: ["Donanım tamiri"],
      },
      { userId: adminSeed.userId, role: "admin" },
    );

    const passivePkgId = await createServiceProduct(
      db,
      {
        categoryId: supportCat!.id,
        slug: "pasif-paket",
        name: "Pasif Paket",
        description: "Satışa kapalı.",
        priceKurus: 100000,
        currency: "TRY",
        vatDisplayMode: "included",
        revisionLimit: null,
        pageLimit: null,
        supportMinutes: 60,
        extraMinutesAmount: null,
        shopierProductRef: "SHP-PAS",
        shopierCheckoutUrl: "https://www.shopier.com/999",
        isActive: false,
        includedFeatures: [],
        excludedFeatures: [],
      },
      { userId: adminSeed.userId, role: "admin" },
    );

    const noUrlPkgId = await createServiceProduct(
      db,
      {
        categoryId: supportCat!.id,
        slug: "link-yok-paket",
        name: "Linki Eksik Paket",
        description: "Henüz Shopier linki yok.",
        priceKurus: 150000,
        currency: "TRY",
        vatDisplayMode: "included",
        revisionLimit: null,
        pageLimit: null,
        supportMinutes: null,
        extraMinutesAmount: 30,
        shopierProductRef: null,
        shopierCheckoutUrl: null,
        isActive: true,
        includedFeatures: [],
        excludedFeatures: [],
      },
      { userId: adminSeed.userId, role: "admin" },
    );

    // Kayan noktalı sayı olmadan kuruş çevrimi kontrolü
    expect(parseDecimalMoneyToKurus("19.99")).toBe(1999);
    expect(parseDecimalMoneyToKurus("2500,50")).toBe(250050);

    // 1. Oturumsuz kullanıcının sipariş oluşturamaması -> seçili slug'ı koruyarak /giris'e yönlendirir
    const unauthRes = (await paketlerAction({
      request: makePostRequest("http://localhost:5173/paketler", {
        productId: activePkgId,
        slug: "aylik-destek-120",
      }),
      params: {},
      context: {},
      unstable_pattern: "/paketler",
    } as never)) as Response;
    expect(unauthRes.status).toBe(302);
    expect(unauthRes.headers.get("Location")).toContain("/giris?redirectTo=");
    expect(await db.select().from(orders)).toHaveLength(0);

    // Müşteri A ve B kayıt
    const cookieA = await registerVerifyAndLogin("musteria5@example.com");
    const cookieB = await registerVerifyAndLogin("musterib5@example.com");

    // 3. İstemciden fiyat manipülasyonu (priceKurus=10 gönderilse bile DB fiyatı 250050 kullanılır)
    const createRes = (await paketlerAction({
      request: makePostRequest(
        "http://localhost:5173/paketler",
        {
          productId: activePkgId,
          slug: "aylik-destek-120",
          idempotencyKey: "route-checkout-request-00001",
          priceKurus: "10",
          totalAmountKurus: "1",
          status: "paid",
        },
        cookieA,
      ),
      params: {},
      context: {},
      unstable_pattern: "/paketler",
    } as never)) as Response;
    expect(createRes.status).toBe(302);
    const createdLocation = createRes.headers.get("Location")!;
    const orderIdA = createdLocation.split("/").pop()!;

    const [custA] = await db
      .select()
      .from(customers)
      .innerJoin(users, eq(customers.userId, users.id))
      .where(eq(users.email, "musteria5@example.com"));
    const ordersA = await getCustomerOrders(db, custA!.customers.id);
    expect(ordersA).toHaveLength(1);
    expect(ordersA[0]?.totalAmountKurus).toBe(250050);
    expect(ordersA[0]?.status).toBe("pending_payment");

    // 2. Müşteri B, Müşteri A'nın sipariş detayını göremez (404 IDOR engeli)
    await expect(
      panelOrderDetailLoader({
        request: new Request(`http://localhost:5173/panel/siparisler/${orderIdA}`, {
          headers: { Cookie: cookieB },
        }),
        params: { orderId: orderIdA },
        context: {},
        unstable_pattern: "/panel/siparisler/:orderId",
      } as never),
    ).rejects.toMatchObject({ status: 404 });

    // 4-5. Pasif ürün ve Shopier bağlantısız üründe sahte ödeme/sipariş engeli
    const passiveAttempt = await paketlerAction({
      request: makePostRequest(
        "http://localhost:5173/paketler",
        {
          productId: passivePkgId,
          slug: "pasif-paket",
          idempotencyKey: "route-passive-package-request-001",
        },
        cookieA,
      ),
      params: {},
      context: {},
      unstable_pattern: "/paketler",
    } as never);
    expect((passiveAttempt as { error?: string }).error).toContain("aktif");

    const noUrlAttempt = await paketlerAction({
      request: makePostRequest(
        "http://localhost:5173/paketler",
        {
          productId: noUrlPkgId,
          slug: "link-yok-paket",
          idempotencyKey: "route-no-checkout-url-request-001",
        },
        cookieA,
      ),
      params: {},
      context: {},
      unstable_pattern: "/paketler",
    } as never);
    expect((noUrlAttempt as { error?: string }).error).toContain("sahte ödeme başlatılmaz");
  });

  it("6-16. Webhook imza, tekrar, double-use, tutar/e-posta uyuşmazlığı, belirsiz sipariş, tarayıcı parametresi, iptal ve iade testleri", async () => {
    const { adapter, db } = getLocalDatabase();
    const adminSeed = await ensureInitialAdminAccount({
      adapter,
      email: "admin-wh@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "POK",
      lastName: "Admin",
    });

    const [supportCat] = await db
      .select()
      .from(serviceCategories)
      .where(eq(serviceCategories.slug, "support_monthly"));

    const monthlyPkgId = await createServiceProduct(
      db,
      {
        categoryId: supportCat!.id,
        slug: "aylik-destek-paketi",
        name: "Aylık 120 Dk Uzaktan Destek",
        description: "AnyDesk destek paketi",
        priceKurus: 300000,
        currency: "TRY",
        vatDisplayMode: "included",
        revisionLimit: null,
        pageLimit: null,
        supportMinutes: 120,
        extraMinutesAmount: null,
        shopierProductRef: "SHP-M120",
        shopierCheckoutUrl: "https://www.shopier.com/555001",
        isActive: true,
        includedFeatures: ["120 dakika AnyDesk destek"],
        excludedFeatures: [],
      },
      { userId: adminSeed.userId, role: "admin" },
    );

    const cookieBuyer = await registerVerifyAndLogin("alici@example.com");
    const [buyerRow] = await db
      .select()
      .from(customers)
      .innerJoin(users, eq(customers.userId, users.id))
      .where(eq(users.email, "alici@example.com"));

    // Alıcı aynı ürünü 3 kez oluşturur (Sipariş 1, Sipariş 2, Sipariş 3)
    const ord1 = await createPokOrderForCustomer(db, adapter, {
      customerId: buyerRow!.customers.id,
      customerCode: buyerRow!.customers.customerCode,
      customerEmail: "alici@example.com",
      productId: monthlyPkgId,
    });
    const ord2 = await createPokOrderForCustomer(db, adapter, {
      customerId: buyerRow!.customers.id,
      customerCode: buyerRow!.customers.customerCode,
      customerEmail: "alici@example.com",
      productId: monthlyPkgId,
    });
    const ord3 = await createPokOrderForCustomer(db, adapter, {
      customerId: buyerRow!.customers.id,
      customerCode: buyerRow!.customers.customerCode,
      customerEmail: "alici@example.com",
      productId: monthlyPkgId,
    });

    // Repeated concurrent submits with the same request key return one durable order.
    const requestKey = "checkout-request-2026-000001";
    const [retryA, retryB] = await Promise.all([
      createPokOrderForCustomer(db, adapter, {
        customerId: buyerRow!.customers.id,
        customerCode: buyerRow!.customers.customerCode,
        customerEmail: "alici@example.com",
        productId: monthlyPkgId,
        idempotencyKey: requestKey,
      }),
      createPokOrderForCustomer(db, adapter, {
        customerId: buyerRow!.customers.id,
        customerCode: buyerRow!.customers.customerCode,
        customerEmail: "alici@example.com",
        productId: monthlyPkgId,
        idempotencyKey: requestKey,
      }),
    ]);
    expect(retryA.orderId).toBe(retryB.orderId);
    expect(await db.select().from(orders)).toHaveLength(4);
    await expect(
      createPokOrderForCustomer(db, adapter, {
        customerId: buyerRow!.customers.id,
        customerCode: buyerRow!.customers.customerCode,
        customerEmail: "alici@example.com",
        productId: "different-product",
        idempotencyKey: requestKey,
      }),
    ).rejects.toThrow("farklı bir hesap veya paket");
    await expect(
      createPokOrderForCustomer(db, adapter, {
        customerId: buyerRow!.customers.id,
        customerCode: buyerRow!.customers.customerCode,
        customerEmail: "alici@example.com",
        productId: monthlyPkgId,
        idempotencyKey: "short",
      }),
    ).rejects.toThrow("anahtarı geçersiz");

    // 13. Tarayıcıdan ?status=success&paid=true gönderilmesi siparişi paid YAPAMAZ ve hak açmaz
    const startCheckoutUi = await panelOrderDetailAction({
      request: makePostRequest(
        `http://localhost:5173/panel/siparisler/${ord1.orderId}`,
        { intent: "start-checkout" },
        cookieBuyer,
      ),
      params: { orderId: ord1.orderId },
      context: {},
      unstable_pattern: "/panel/siparisler/:orderId",
    } as never);
    expect((startCheckoutUi as { checkoutUrl?: string }).checkoutUrl).toBe(
      "https://www.shopier.com/555001",
    );

    await panelOrderDetailLoader({
      request: new Request(
        `http://localhost:5173/panel/siparisler/${ord1.orderId}?status=success&paid=true`,
        { headers: { Cookie: cookieBuyer } },
      ),
      params: { orderId: ord1.orderId },
      context: {},
      unstable_pattern: "/panel/siparisler/:orderId",
    } as never);
    const ord1AfterBrowser = await getCustomerOrderDetail(db, ord1.orderId, buyerRow!.customers.id);
    expect(ord1AfterBrowser?.order.status).toBe("awaiting_verification");
    expect(await db.select().from(supportEntitlements)).toHaveLength(0);

    // 16. order.created geldiğinde API ödeme durumu unpaid ise hak oluşturulmaz
    apiFixture.ordersMap.set("SHP-ORD-UNPAID", {
      id: "SHP-ORD-UNPAID",
      status: "unfulfilled",
      paymentStatus: "unpaid",
      currency: "TRY",
      totals: { total: "3000.00" },
      shippingInfo: { email: "alici@example.com" },
      note: ord1.orderCode,
      lineItems: [{ productId: "SHP-M120", title: "Aylık Destek", quantity: 1 }],
    });
    const unpaidWhRes = (await webhookAction({
      request: makeWebhookRequest(
        JSON.stringify({ event: "order.created", data: { id: "SHP-ORD-UNPAID" } }),
      ),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never)) as Response;
    expect(unpaidWhRes.status).toBe(200);
    expect(await db.select().from(supportEntitlements)).toHaveLength(0);

    // 7-8. Geçersiz imza ve değiştirilmiş gövde imzası -> HTTP 403 reddi
    const validRawForSign = JSON.stringify({ event: "order.created", data: { id: "SHP-TAMPER" } });
    const realSig = computeShopierWebhookSignature(validRawForSign, WEBHOOK_TEST_SECRET);

    const invalidSigRes = (await webhookAction({
      request: makeWebhookRequest(validRawForSign, { signature: "0".repeat(64) }),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never)) as Response;
    expect(invalidSigRes.status).toBe(403);

    const tamperedBody = JSON.stringify({ event: "order.created", data: { id: "SHP-HACKED" } });
    const tamperedSigRes = (await webhookAction({
      request: makeWebhookRequest(tamperedBody, { signature: realSig }),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never)) as Response;
    expect(tamperedSigRes.status).toBe(403);

    // HTTP (HTTPS olmayan) istek reddedilir
    const httpRejected = (await webhookAction({
      request: makeWebhookRequest(validRawForSign, { signature: realSig, https: false }),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never)) as Response;
    expect(httpRejected.status).toBe(400);

    // 11. Tutar veya para birimi uyuşmazlığı -> review_required
    apiFixture.ordersMap.set("SHP-ORD-MISMATCH", {
      id: "SHP-ORD-MISMATCH",
      status: "unfulfilled",
      paymentStatus: "paid",
      currency: "USD",
      totals: { total: "100.00" },
      shippingInfo: { email: "alici@example.com" },
      note: ord1.orderCode,
      lineItems: [{ productId: "SHP-M120", title: "Aylık Destek", quantity: 1 }],
    });
    await webhookAction({
      request: makeWebhookRequest(
        JSON.stringify({ event: "order.created", data: { id: "SHP-ORD-MISMATCH" } }),
      ),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never);
    const ord1Mismatch = await getCustomerOrderDetail(db, ord1.orderId, buyerRow!.customers.id);
    expect(ord1Mismatch?.order.status).toBe("review_required");
    expect(await db.select().from(supportEntitlements)).toHaveLength(0);

    // 12. Belirsiz eşleştirme (note boş, yalnızca email + tutar uyuşuyor) -> ASLA otomatik onaylanmaz!
    apiFixture.ordersMap.set("SHP-ORD-AMBIG", {
      id: "SHP-ORD-AMBIG",
      status: "fulfilled",
      paymentStatus: "paid",
      currency: "TRY",
      totals: { total: "3000.00" },
      shippingInfo: { email: "alici@example.com" },
      note: "",
      lineItems: [{ productId: "SHP-M120", title: "Aylık Destek", quantity: 1 }],
    });
    const ambigBody = JSON.stringify({ event: "order.fulfilled", data: { id: "SHP-ORD-AMBIG" } });
    const ambigRes = (await webhookAction({
      request: makeWebhookRequest(ambigBody),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never)) as Response;
    const ambigJson = (await ambigRes.json()) as { processingStatus: string };
    expect(ambigJson.processingStatus).toBe("review_required");
    expect(await db.select().from(payments)).toHaveLength(0);

    // 6 & 9. Geçerli imza + API paid + benzersiz ORD kodu -> paid + 120 dk hak (otomatik yenileme yok!)
    apiFixture.ordersMap.set("SHP-ORD-OK-1", {
      id: "SHP-ORD-OK-1",
      status: "fulfilled",
      paymentStatus: "paid",
      currency: "TRY",
      totals: { total: "3000.00" },
      shippingInfo: { email: "alici@example.com" },
      note: `Sipariş referansım: ${ord2.orderCode}`,
      lineItems: [{ productId: "SHP-M120", title: "Aylık Destek", quantity: 1 }],
    });
    const okRaw = JSON.stringify({ event: "order.created", data: { id: "SHP-ORD-OK-1" } });
    const okRes1 = (await webhookAction({
      request: makeWebhookRequest(okRaw),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never)) as Response;
    expect(okRes1.status).toBe(200);

    const ord2Paid = await getCustomerOrderDetail(db, ord2.orderId, buyerRow!.customers.id);
    expect(ord2Paid?.order.status).toBe("paid");
    expect(ord2Paid?.order.matchStatus).toBe("auto_matched");
    expect(await db.select().from(payments)).toHaveLength(1);
    expect(await db.select().from(supportEntitlements)).toHaveLength(1);
    expect(await db.select().from(subscriptions)).toHaveLength(1);

    // Aynı sipariş için ikinci kez ödeme başlatılamaz
    await expect(
      startCheckoutOnExistingOrder(db, {
        orderId: ord2.orderId,
        customerId: buyerRow!.customers.id,
      }),
    ).rejects.toThrow();

    // 9. Aynı webhook ikinci kez gelirse idempotent (200 duplicate), ikinci kez dakika EKLEMEZ
    const okRes2 = (await webhookAction({
      request: makeWebhookRequest(okRaw),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never)) as Response;
    expect(okRes2.status).toBe(200);
    const okJson2 = (await okRes2.json()) as { processingStatus: string };
    expect(okJson2.processingStatus).toBe("duplicate");
    expect(await db.select().from(supportEntitlements)).toHaveLength(1);

    // 10. Aynı Shopier sipariş ID'si yönetici tarafından başka siparişe ikinci kez bağlanamaz
    await expect(
      adminVerifyAndLinkOrderManual(db, {
        targetPokOrderId: ord3.orderId,
        shopierOrderId: "SHP-ORD-OK-1",
        evidenceRef: "TX-DUP",
        reason: "İkinci siparişe bağlama denemesi",
        actorUserId: adminSeed.userId,
        actorRole: "admin",
        apiClient: apiFixture,
      }),
    ).rejects.toThrow(/zaten başka bir POK siparişine/i);

    // Öte yandan note eksik olan SHP-ORD-AMBIG siparişi yönetici tarafından ord1'e (inceleme/tutar uyuşmayan veya temiz) manuel doğrulanabilir;
    // önce ord3'e SHP-ORD-AMBIG bağlamayı doğrulayalım
    await adminVerifyAndLinkOrderManual(db, {
      targetPokOrderId: ord3.orderId,
      shopierOrderId: "SHP-ORD-AMBIG",
      evidenceRef: "API_ORDER_SHP-ORD-AMBIG",
      reason: "Müşteri notu boş bırakmıştı; alıcı e-postası ve 3000 TRY teyit edildi.",
      actorUserId: adminSeed.userId,
      actorRole: "admin",
      apiClient: apiFixture,
    });
    const ord3Paid = await getCustomerOrderDetail(db, ord3.orderId, buyerRow!.customers.id);
    expect(ord3Paid?.order.status).toBe("paid");
    expect(ord3Paid?.order.matchStatus).toBe("manual_matched");

    // 14. İptal edilen siparişin ücretli kabul edilmemesi
    const ordCancelled = await createPokOrderForCustomer(db, adapter, {
      customerId: buyerRow!.customers.id,
      customerCode: buyerRow!.customers.customerCode,
      customerEmail: "alici@example.com",
      productId: monthlyPkgId,
    });
    await cancelOrderByCustomer(db, {
      orderId: ordCancelled.orderId,
      customerId: buyerRow!.customers.id,
    });
    apiFixture.ordersMap.set("SHP-ORD-CANCELLED-PAY", {
      id: "SHP-ORD-CANCELLED-PAY",
      status: "fulfilled",
      paymentStatus: "paid",
      currency: "TRY",
      totals: { total: "3000.00" },
      shippingInfo: { email: "alici@example.com" },
      note: ordCancelled.orderCode,
      lineItems: [{ productId: "SHP-M120", title: "Aylık Destek", quantity: 1 }],
    });
    await webhookAction({
      request: makeWebhookRequest(
        JSON.stringify({ event: "order.created", data: { id: "SHP-ORD-CANCELLED-PAY" } }),
      ),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never);
    const stillCancelled = await getCustomerOrderDetail(
      db,
      ordCancelled.orderId,
      buyerRow!.customers.id,
    );
    expect(stillCancelled?.order.status).toBe("cancelled");

    // 15. İade talebi (waiting) vs tamamlanan iade (succeeded) ve tekrar gönderim idempotency
    apiFixture.refundsMap.set("SHP-REF-1", {
      id: "SHP-REF-1",
      orderId: "SHP-ORD-OK-1",
      status: "waiting",
      currency: "TRY",
      total: "3000.00",
      note: "Müşteri iade talebi",
    });
    await webhookAction({
      request: makeWebhookRequest(
        JSON.stringify({ event: "refund.requested", data: { id: "SHP-REF-1", orderId: "SHP-ORD-OK-1" } }),
      ),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never);
    const ord2PendingRefund = await getCustomerOrderDetail(db, ord2.orderId, buyerRow!.customers.id);
    expect(ord2PendingRefund?.order.status).toBe("refund_pending");
    expect(ord2PendingRefund?.refunds[0]?.status).toBe("requested");

    // İade tamamlandığında (refund.updated -> succeeded) -> refunded + tekrarlanan bildirim idempotent
    apiFixture.refundsMap.set("SHP-REF-1", {
      id: "SHP-REF-1",
      orderId: "SHP-ORD-OK-1",
      status: "succeeded",
      currency: "TRY",
      total: "3000.00",
      note: "İade onaylandı",
    });
    const refUpdatedBody = JSON.stringify({
      event: "refund.updated",
      data: { id: "SHP-REF-1", orderId: "SHP-ORD-OK-1" },
    });
    await webhookAction({
      request: makeWebhookRequest(refUpdatedBody),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never);
    // Farklı deliveryKey ile tekrar gelse bile shopierRefundId idempotency korur
    await webhookAction({
      request: makeWebhookRequest(
        JSON.stringify({
          deliveryId: "retry-diff-key-2",
          event: "refund.updated",
          data: { id: "SHP-REF-1", orderId: "SHP-ORD-OK-1" },
        }),
      ),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never);

    const ord2Refunded = await getCustomerOrderDetail(db, ord2.orderId, buyerRow!.customers.id);
    expect(ord2Refunded?.order.status).toBe("refunded");
    const ord2Refunds = await db.select().from(refunds).where(eq(refunds.pokOrderId, ord2.orderId));
    expect(ord2Refunds).toHaveLength(1);
    expect(ord2Refunds[0]?.status).toBe("completed");

    const allAudit = await db.select().from(auditLogs);
    const auditActions = allAudit.map((a) => a.action);
    expect(auditActions).toContain("SHOPIER_WEBHOOK_INVALID_SIGNATURE");
    expect(auditActions).toContain("ADMIN_MANUAL_ORDER_VERIFIED");
    expect(auditActions).toContain("CHECKOUT_BROWSER_RETURN_UNVERIFIED");
  });

  it("17-18. Support & Customer rol sınırları ve eksik API anahtarı / eksik webhook token güvenli davranışı", async () => {
    const { adapter, db } = getLocalDatabase();
    const adminSeed = await ensureInitialAdminAccount({
      adapter,
      email: "admin-rbac@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "POK",
      lastName: "Admin",
    });

    const supportCookie = await registerVerifyAndLogin("support5@example.com");
    const [supUser] = await db.select().from(users).where(eq(users.email, "support5@example.com"));
    await changeUserRoleByAdmin(db, {
      targetUserId: supUser!.id,
      newRole: "support",
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });

    // 17. Support rolü Shopier ödeme/sipariş/iade yönetim rotalarına giremez (403)
    await expect(
      yonetimSiparislerLoader({
        request: new Request("http://localhost:5173/yonetim/siparisler", {
          headers: { Cookie: supportCookie },
        }),
        params: {},
        context: {},
        unstable_pattern: "/yonetim/siparisler",
      } as never),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      yonetimShopierLoader({
        request: new Request("http://localhost:5173/yonetim/shopier-odemeleri", {
          headers: { Cookie: supportCookie },
        }),
        params: {},
        context: {},
        unstable_pattern: "/yonetim/shopier-odemeleri",
      } as never),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      yonetimIadeLoader({
        request: new Request("http://localhost:5173/yonetim/iptal-iadeler", {
          headers: { Cookie: supportCookie },
        }),
        params: {},
        context: {},
        unstable_pattern: "/yonetim/iptal-iadeler",
      } as never),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      yonetimShopierAction({
        request: makePostRequest(
          "http://localhost:5173/yonetim/shopier-odemeleri",
          { intent: "requery", shopierOrderId: "123" },
          supportCookie,
        ),
        params: {},
        context: {},
        unstable_pattern: "/yonetim/shopier-odemeleri",
      } as never),
    ).rejects.toMatchObject({ status: 403 });

    // 18. Eksik PAT durumunda webhook crash etmez, sahte onay vermez, review_required yazar
    apiFixture.configured = false;
    const noPatBody = JSON.stringify({ event: "order.created", data: { id: "SHP-NO-PAT-1" } });
    const noPatRes = (await webhookAction({
      request: makeWebhookRequest(noPatBody),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never)) as Response;
    expect(noPatRes.status).toBe(200);
    const noPatJson = (await noPatRes.json()) as { processingStatus: string };
    expect(noPatJson.processingStatus).toBe("review_required");
    expect(await db.select().from(payments)).toHaveLength(0);

    // Eksik webhook token -> 503 reddi
    delete process.env.SHOPIER_WEBHOOK_TOKEN;
    const noTokenRes = (await webhookAction({
      request: makeWebhookRequest(noPatBody),
      params: {},
      context: {},
      unstable_pattern: "/api/webhooks/shopier",
    } as never)) as Response;
    expect(noTokenRes.status).toBe(503);
  });

  it("19. Önceki Aşama 3–4 migrationları ve verileri Aşama 5 migrationıyla eksiksiz korunur", async () => {
    const preStage5Dir = join(tempDir, "pre-stage5-migrations");
    mkdirSync(join(preStage5Dir, "meta"), { recursive: true });
    copyFileSync(
      resolve(process.cwd(), "drizzle/0000_normal_strong_guy.sql"),
      join(preStage5Dir, "0000_normal_strong_guy.sql"),
    );
    copyFileSync(
      resolve(process.cwd(), "drizzle/0001_cooing_ben_parker.sql"),
      join(preStage5Dir, "0001_cooing_ben_parker.sql"),
    );
    copyFileSync(
      resolve(process.cwd(), "drizzle/meta/0000_snapshot.json"),
      join(preStage5Dir, "meta/0000_snapshot.json"),
    );
    copyFileSync(
      resolve(process.cwd(), "drizzle/meta/0001_snapshot.json"),
      join(preStage5Dir, "meta/0001_snapshot.json"),
    );
    const fullJournal = JSON.parse(
      readFileSync(resolve(process.cwd(), "drizzle/meta/_journal.json"), "utf8"),
    ) as { version: string; dialect: string; entries: Array<{ idx: number }> };
    writeFileSync(
      join(preStage5Dir, "meta/_journal.json"),
      JSON.stringify({ ...fullJournal, entries: fullJournal.entries.slice(0, 2) }),
    );

    const upgradeDbFile = join(tempDir, "stage4-to-stage5.sqlite");
    const raw = new Database(upgradeDbFile);
    migrateBetterSqlite(drizzleBetterSqlite(raw), { migrationsFolder: preStage5Dir });

    const nowSec = Math.floor(Date.now() / 1000);
    raw
      .prepare(
        `INSERT INTO users (id, name, first_name, last_name, email, email_verified, role, account_status, created_at, updated_at)
         VALUES ('u-s4', 'Kemal Kaya', 'Kemal', 'Kaya', 'kemal@example.com', 1, 'customer', 'active', ?, ?)`,
      )
      .run(nowSec, nowSec);
    raw
      .prepare(
        `INSERT INTO customer_sequences (key, prefix, current_val, updated_at) VALUES ('customer', 'M-', 100001, ?)`,
      )
      .run(nowSec);
    raw
      .prepare(
        `INSERT INTO customers (id, user_id, customer_code, created_at, updated_at) VALUES ('c-s4', 'u-s4', 'M-100001', ?, ?)`,
      )
      .run(nowSec, nowSec);
    raw
      .prepare(
        `INSERT INTO service_categories (id, slug, name, sort_order, is_active, created_at, updated_at)
         VALUES ('cat-web-design', 'web_design', 'Web Tasarımı', 1, 1, ?, ?)`,
      )
      .run(nowSec, nowSec);
    raw
      .prepare(
        `INSERT INTO service_products (id, category_id, slug, name, description, price_kurus, currency, vat_display_mode, is_active, created_at, updated_at)
         VALUES ('prod-s4', 'cat-web-design', 'web-baslangic', 'Web Başlangıç', 'Açıklama', 500000, 'TRY', 'included', 1, ?, ?)`,
      )
      .run(nowSec, nowSec);
    raw.close();

    // Şimdi Stage 5 bundle aç (0002 migration uygulanır)
    const upgraded = createDatabaseBundle(upgradeDbFile);
    const [keptUser] = await upgraded.db.select().from(users).where(eq(users.id, "u-s4"));
    const [keptCust] = await upgraded.db.select().from(customers).where(eq(customers.id, "c-s4"));
    const [keptProd] = await upgraded.db
      .select()
      .from(serviceProducts)
      .where(eq(serviceProducts.id, "prod-s4"));
    const webhookRows = await upgraded.db.select().from(shopierWebhookEvents);
    const orderRows = await upgraded.db.select().from(orders);

    expect(keptUser?.email).toBe("kemal@example.com");
    expect(keptCust?.customerCode).toBe("M-100001");
    expect(keptProd?.priceKurus).toBe(500000);
    expect(webhookRows).toHaveLength(0);
    expect(orderRows).toHaveLength(0);
    upgraded.adapter.close();
  });
});
