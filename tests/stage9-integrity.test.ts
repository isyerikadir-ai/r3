// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import { ensureInitialAdminAccount } from "~/server/auth/adminSeed";
import { createAuthInstance, resetAuthCacheForTests } from "~/server/auth/auth";
import { D1DatabaseAdapter } from "~/server/db/adapters/d1";
import { getLocalDatabase, resetLocalDatabaseForTests } from "~/server/db/client";
import {
  auditLogs,
  customers,
  notifications,
  orderItems,
  orders,
  payments,
  privateFiles,
  projectBriefs,
  projects,
  projectStatusHistory,
  revisions,
  serviceCategories,
  serviceProductSnapshots,
  shopierOrders,
  subscriptions,
  supportEntitlements,
  supportSessions,
  supportUsage,
  users,
} from "~/server/db/schema";
import { parseSnapshotRevisionPolicy } from "~/server/domain/projectStateMachine";
import {
  deletePrivateFileAuthorized,
  downloadPrivateFileAuthorized,
  inspectPrivateFileReconciliation,
  listPrivateFilesForCustomer,
  reconcilePendingPrivateFiles,
  uploadPrivateFile,
} from "~/server/repositories/fileRepository";
import {
  adminVerifyAndLinkOrderManual,
  createPokOrderForCustomer,
  processShopierWebhook,
} from "~/server/repositories/orderRepository";
import { createServiceProduct, updateServiceProduct } from "~/server/repositories/packageRepository";
import {
  createProjectRecord,
  listBriefsForStaff,
  listRevisionsForStaff,
  requestCustomerProjectRevision,
  submitCustomerProjectBrief,
  updateProjectStatus,
  updateRevisionByStaff,
} from "~/server/repositories/projectRepository";
import {
  completeSupportSessionByStaff,
  getCustomerSupportBalance,
  grantSupportEntitlementByAdmin,
  listSupportOverviewForStaff,
  startSupportSessionByStaff,
} from "~/server/repositories/supportMinutesRepository";
import { createCustomerTicket } from "~/server/repositories/supportRepository";
import { buildOutboxNotificationStep, dispatchPendingNotifications, retryNotificationByAdmin } from "~/server/services/notificationService";
import { InMemoryPrivateStorageAdapter, R2PrivateStorageAdapter } from "~/server/services/privateFiles";
import {
  computeShopierWebhookSignature,
  getShopierApiClient,
  sanitizeShopierCheckoutUrl,
  verifyShopierWebhookSignature,
  type IShopierApiClient,
} from "~/server/services/shopier";
import type { WorkerEnv } from "../workers/app";

const tempDirs: string[] = [];

function useTempDb() {
  const dir = mkdtempSync(join(tmpdir(), "pok-stage9-"));
  tempDirs.push(dir);
  process.env.POK_DB_PATH = join(dir, "test.sqlite");
  process.env.POK_STORAGE_DIR = join(dir, "storage");
  process.env.BETTER_AUTH_SECRET = "pok-stage9-integrity-secret-minimum-32-chars!";
  process.env.BETTER_AUTH_URL = "http://localhost:5173";
  resetAuthCacheForTests();
  resetLocalDatabaseForTests();
  return dir;
}

async function createVerifiedCustomer(email: string, name: string) {
  const { adapter, db } = getLocalDatabase();
  const auth = createAuthInstance({ adapter });
  await auth.api.signUpEmail({
    body: {
      email,
      password: "StrongPassword123!",
      name,
      firstName: name.split(" ")[0] || "Test",
      lastName: name.split(" ")[1] || "Müşteri",
    } as never,
  });
  const [userRow] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  await db.update(users).set({ emailVerified: true }).where(eq(users.id, userRow!.id));
  const customerCode = await adapter.assignCustomerCode(userRow!.id);
  const [cust] = await db.select().from(customers).where(eq(customers.userId, userRow!.id)).limit(1);
  return { user: userRow!, customer: cust!, customerCode };
}

async function seedAdmin() {
  const { adapter } = getLocalDatabase();
  const res = await ensureInitialAdminAccount({
    adapter,
    email: "admin-stage9@example.com",
    password: "AdminStage9Password!",
    firstName: "POK",
    lastName: "Admin",
  });
  return res.userId;
}

async function applyDrizzleMigrationsToD1(d1: D1Database) {
  const dir = resolve(process.cwd(), "drizzle");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const raw = readFileSync(resolve(dir, file), "utf8");
    const chunks = raw
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of chunks) {
      await d1.prepare(stmt).run();
    }
  }
}

afterAll(() => {
  resetAuthCacheForTests();
  resetLocalDatabaseForTests();
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("POK Aşama 9 — İşlem Bütünlüğü, State Machine, Hata Enjeksiyonu ve Eşzamanlılık Testleri", () => {
  it("1-2. Hata enjeksiyonu: proje oluşturma ve brief kaydında atomik geri alma (zero partial state)", async () => {
    useTempDb();
    const { db } = getLocalDatabase();
    const adminId = await seedAdmin();
    const c1 = await createVerifiedCustomer("atomic1@example.com", "Atomik Müşteri");

    // 1) Proje oluşturma sırasında audit adımında (adım 3) hata oluşursa proje ve geçmişi geri alınır
    await expect(
      createProjectRecord(db, {
        customerId: c1.customer.id,
        title: "Geri Alınacak Proje",
        actorUserId: adminId,
        actorRole: "admin",
        atomicOptions: { injectFailureAtStep: 3 },
      }),
    ).rejects.toThrow("Enjekte edilen atomik işlem hatası");

    expect(await db.select().from(projects)).toHaveLength(0);
    expect(await db.select().from(projectStatusHistory)).toHaveLength(0);

    // Normal şekilde proje oluştur
    const created = await createProjectRecord(db, {
      customerId: c1.customer.id,
      title: "Atomik Brief Test Projesi",
      actorUserId: adminId,
      actorRole: "admin",
    });

    // 2) Brief kaydından sonra durum geçmişi adımında (adım 1) hata oluşursa brief de geri alınır
    await expect(
      submitCustomerProjectBrief(db, {
        projectId: created.projectId,
        customerId: c1.customer.id,
        userId: c1.user.id,
        siteName: "Bozuk Brief Denemesi",
        sector: "Yazılım",
        hasDomain: true,
        hasHosting: false,
        hasEmail: false,
        atomicOptions: { injectFailureAtStep: 1 },
      }),
    ).rejects.toThrow("Enjekte edilen atomik işlem hatası");

    expect(await db.select().from(projectBriefs)).toHaveLength(0);
    const [projAfterFail] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, created.projectId));
    expect(projAfterFail?.status).toBe("brief_pending");
    expect(await listBriefsForStaff(db)).toHaveLength(0);
  });

  it("3-6 & 13. Revizyon limit politikası (0, pozitif, null, bozuk JSON), snapshot izolasyonu, eşzamanlılık ve IDOR", async () => {
    useTempDb();
    const { adapter, db } = getLocalDatabase();
    const adminId = await seedAdmin();
    const c1 = await createVerifiedCustomer("rev1@example.com", "Revizyon Bir");
    const c2 = await createVerifiedCustomer("rev2@example.com", "Revizyon İki");

    const [webCat] = await db
      .select()
      .from(serviceCategories)
      .where(eq(serviceCategories.slug, "web_design"))
      .limit(1);

    // A) Pozitif limit = 1 olan ürün -> siparişten sonra paket 5 revizyona çıkarılsa bile eski sipariş 1'de kalır
    const cappedProdId = await createServiceProduct(
      db,
      {
        categoryId: webCat!.id,
        slug: "stage9-rev-cap-1",
        name: "1 Revizyonlu Web Paketi",
        description: "Test paketi",
        priceKurus: 150_000,
        vatDisplayMode: "excluded_note",
        revisionLimit: 1,
        pageLimit: 5,
        supportMinutes: null,
        extraMinutesAmount: null,
        isActive: true,
        shopierProductRef: "SHP-CAP-1",
        shopierCheckoutUrl: "https://www.shopier.com/ShowProductNew/products.php?id=9001",
        includedFeatures: ["Mobil uyum"],
        excludedFeatures: ["Hosting"],
      },
      { userId: adminId, role: "admin" },
    );

    const ord1 = await createPokOrderForCustomer(db, adapter, {
      customerId: c1.customer.id,
      customerCode: c1.customerCode,
      customerEmail: c1.user.email,
      productId: cappedProdId,
    });
    await db.update(orders).set({ status: "paid", paidAt: new Date() }).where(eq(orders.id, ord1.orderId));

    // Paketi sonradan 5 revizyona güncelle -> eski siparişin snapshot'ı 1 olarak kalmalı!
    await updateServiceProduct(
      db,
      cappedProdId,
      {
        categoryId: webCat!.id,
        slug: "stage9-rev-cap-1",
        name: "Güncellenmiş Paket",
        description: "Test paketi",
        priceKurus: 250_000,
        vatDisplayMode: "excluded_note",
        revisionLimit: 5,
        pageLimit: 5,
        supportMinutes: null,
        extraMinutesAmount: null,
        isActive: true,
        shopierProductRef: "SHP-CAP-1",
        shopierCheckoutUrl: "https://www.shopier.com/ShowProductNew/products.php?id=9001",
        includedFeatures: ["Mobil uyum"],
        excludedFeatures: ["Hosting"],
      },
      { userId: adminId, role: "admin" },
    );

    const cappedProj = await createProjectRecord(db, {
      customerId: c1.customer.id,
      pokOrderId: ord1.orderId,
      title: "Sınırlı Revizyon Projesi",
      status: "preview_ready",
      actorUserId: adminId,
      actorRole: "admin",
    });

    // IDOR: Müşteri 2, Müşteri 1'in projesinde revizyon açamaz
    await expect(
      requestCustomerProjectRevision(db, {
        projectId: cappedProj.projectId,
        customerId: c2.customer.id,
        userId: c2.user.id,
        requestNotes: "Yetkisiz çapraz müşteri revizyon talebi denemesi.",
      }),
    ).rejects.toThrow("yetkiniz yok");

    // Eşzamanlı 2 revizyon talebi (limit=1): yalnızca 1'i başarılı olmalı!
    const concurrentRevs = await Promise.allSettled([
      requestCustomerProjectRevision(db, {
        projectId: cappedProj.projectId,
        customerId: c1.customer.id,
        userId: c1.user.id,
        requestNotes: "Eşzamanlı birinci revizyon talebi açıklaması.",
      }),
      requestCustomerProjectRevision(db, {
        projectId: cappedProj.projectId,
        customerId: c1.customer.id,
        userId: c1.user.id,
        requestNotes: "Eşzamanlı ikinci revizyon talebi açıklaması.",
      }),
    ]);

    const fulfilled = concurrentRevs.filter((r) => r.status === "fulfilled");
    const rejected = concurrentRevs.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const savedRevs = await db
      .select()
      .from(revisions)
      .where(eq(revisions.projectId, cappedProj.projectId));
    expect(savedRevs).toHaveLength(1);
    expect(savedRevs[0]?.revisionNo).toBe(1);

    // B) revisionLimit: 0 -> dahil revizyon hakkı yok
    const zeroProdId = await createServiceProduct(
      db,
      {
        categoryId: webCat!.id,
        slug: "stage9-rev-zero",
        name: "Revizyonsuz Başlangıç",
        description: "0 revizyon",
        priceKurus: 90_000,
        vatDisplayMode: "excluded_note",
        revisionLimit: 0,
        pageLimit: 1,
        supportMinutes: null,
        extraMinutesAmount: null,
        isActive: true,
        shopierProductRef: "SHP-ZERO",
        shopierCheckoutUrl: "https://www.shopier.com/ShowProductNew/products.php?id=9002",
        includedFeatures: [],
        excludedFeatures: [],
      },
      { userId: adminId, role: "admin" },
    );
    const ordZero = await createPokOrderForCustomer(db, adapter, {
      customerId: c1.customer.id,
      customerCode: c1.customerCode,
      customerEmail: c1.user.email,
      productId: zeroProdId,
    });
    const zeroProj = await createProjectRecord(db, {
      customerId: c1.customer.id,
      pokOrderId: ordZero.orderId,
      title: "0 Revizyonlu Proje",
      status: "preview_ready",
      actorUserId: adminId,
      actorRole: "admin",
    });

    await expect(
      requestCustomerProjectRevision(db, {
        projectId: zeroProj.projectId,
        customerId: c1.customer.id,
        userId: c1.user.id,
        requestNotes: "Sıfır haklı pakette revizyon açma denemesi.",
      }),
    ).rejects.toThrow("0 revizyon");

    // C) revisionLimit: null -> sınırsız revizyon, revisionNo sıralı artar
    const nullProdId = await createServiceProduct(
      db,
      {
        categoryId: webCat!.id,
        slug: "stage9-rev-unlimited",
        name: "Sınırsız Revizyonlu Kurumsal",
        description: "null revizyon",
        priceKurus: 350_000,
        vatDisplayMode: "excluded_note",
        revisionLimit: null,
        pageLimit: 10,
        supportMinutes: null,
        extraMinutesAmount: null,
        isActive: true,
        shopierProductRef: "SHP-UNL",
        shopierCheckoutUrl: "https://www.shopier.com/ShowProductNew/products.php?id=9003",
        includedFeatures: [],
        excludedFeatures: [],
      },
      { userId: adminId, role: "admin" },
    );
    const ordUnl = await createPokOrderForCustomer(db, adapter, {
      customerId: c1.customer.id,
      customerCode: c1.customerCode,
      customerEmail: c1.user.email,
      productId: nullProdId,
    });
    const unlProj = await createProjectRecord(db, {
      customerId: c1.customer.id,
      pokOrderId: ordUnl.orderId,
      title: "Sınırsız Revizyonlu Proje",
      status: "preview_ready",
      actorUserId: adminId,
      actorRole: "admin",
    });
    const unlRes = await Promise.all([
      requestCustomerProjectRevision(db, {
        projectId: unlProj.projectId,
        customerId: c1.customer.id,
        userId: c1.user.id,
        requestNotes: "Sınırsız pakette birinci eşzamanlı revizyon.",
      }),
      requestCustomerProjectRevision(db, {
        projectId: unlProj.projectId,
        customerId: c1.customer.id,
        userId: c1.user.id,
        requestNotes: "Sınırsız pakette ikinci eşzamanlı revizyon.",
      }),
    ]);
    expect(unlRes.map((r) => r.revisionNo).sort()).toEqual([1, 2]);

    // D) Bozuk snapshot JSON hak kontrolünü atlatamaz; güvenli biçimde reddeder ve audit log yazar
    const [ordItemZero] = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, ordZero.orderId))
      .limit(1);
    await db
      .update(serviceProductSnapshots)
      .set({ scopeJson: "{BOZUK_JSON!!" })
      .where(eq(serviceProductSnapshots.id, ordItemZero!.productSnapshotId));

    await expect(
      requestCustomerProjectRevision(db, {
        projectId: zeroProj.projectId,
        customerId: c1.customer.id,
        userId: c1.user.id,
        requestNotes: "Bozuk snapshot JSON üzerinden revizyon atlatma denemesi.",
      }),
    ).rejects.toThrow("bozuk");

    expect(parseSnapshotRevisionPolicy("{}").valid).toBe(false);
    expect(parseSnapshotRevisionPolicy('{"revisionLimit":-2}').valid).toBe(false);
    expect(parseSnapshotRevisionPolicy('{"revisionLimit":null}')).toEqual({
      valid: true,
      kind: "unlimited",
    });

    const corruptAudit = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "PROJECT_REVISION_BLOCKED_CORRUPT_SNAPSHOT"));
    expect(corruptAudit.length).toBeGreaterThanOrEqual(1);
  });

  it("7. Merkezi proje state machine: geçersiz geçişler reddedilir; revizyon tamamlanınca proje preview_ready olur", async () => {
    useTempDb();
    const { db } = getLocalDatabase();
    const adminId = await seedAdmin();
    const c1 = await createVerifiedCustomer("sm@example.com", "State Machine");

    const smOrderId = crypto.randomUUID();
    const smSnapId = crypto.randomUUID();
    await db.insert(serviceProductSnapshots).values({
      id: smSnapId,
      productId: null,
      orderId: smOrderId,
      name: "State Machine Test Paketi",
      description: "Test fixture",
      priceKurus: 1000,
      currency: "TRY",
      vatDisplayMode: "included",
      scopeJson: JSON.stringify({ revisionLimit: 2 }),
    });
    await db.insert(shopierOrders).values({
      id: smOrderId,
      orderCode: `SM-${smOrderId.slice(0, 8)}`,
      customerId: c1.customer.id,
      productSnapshotId: smSnapId,
      amountKurus: 1000,
      currency: "TRY",
      paymentStatus: "paid",
      fulfillmentStatus: "fulfilled",
    });

    const proj = await createProjectRecord(db, {
      customerId: c1.customer.id,
      orderId: smOrderId,
      title: "Durum Makinesi Projesi",
      actorUserId: adminId,
      actorRole: "admin",
    });

    // Geçersiz: brief_pending -> delivered doğrudan geçiş engellenir
    await expect(
      updateProjectStatus(db, {
        projectId: proj.projectId,
        toStatus: "delivered",
        actorUserId: adminId,
        actorRole: "admin",
      }),
    ).rejects.toThrow("Geçersiz proje durum geçişi");

    // Geçerli akış: brief_pending -> designing -> preview_ready
    await updateProjectStatus(db, {
      projectId: proj.projectId,
      toStatus: "designing",
      actorUserId: adminId,
      actorRole: "admin",
    });
    await updateProjectStatus(db, {
      projectId: proj.projectId,
      toStatus: "preview_ready",
      actorUserId: adminId,
      actorRole: "admin",
    });

    const rev = await requestCustomerProjectRevision(db, {
      projectId: proj.projectId,
      customerId: c1.customer.id,
      userId: c1.user.id,
      requestNotes: "Yazı boyutunu biraz büyütebilir miyiz?",
    });

    await updateRevisionByStaff(db, {
      revisionId: rev.revisionId,
      status: "completed",
      responseNotes: "Uygulandı.",
      actorUserId: adminId,
      actorRole: "admin",
    });

    const [afterRevProj] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, proj.projectId));
    expect(afterRevProj?.status).toBe("preview_ready");

    // Geçerli teslim: preview_ready -> delivered, sonra geriye dönüş engelli
    await updateProjectStatus(db, {
      projectId: proj.projectId,
      toStatus: "delivered",
      actorUserId: adminId,
      actorRole: "admin",
    });
    await expect(
      updateProjectStatus(db, {
        projectId: proj.projectId,
        toStatus: "brief_pending",
        actorUserId: adminId,
        actorRole: "admin",
      }),
    ).rejects.toThrow("Geçersiz proje durum geçişi");
    expect(await listRevisionsForStaff(db)).toHaveLength(1);
  });

  it("8. Ödeme webhook tekrarı, kısmi iade ve tam iade kuralları (dakika ve teslimat geçmişi korunur)", async () => {
    useTempDb();
    const { adapter, db } = getLocalDatabase();
    const adminId = await seedAdmin();
    const c1 = await createVerifiedCustomer("refund1@example.com", "İade Testi");

    const [supCat] = await db
      .select()
      .from(serviceCategories)
      .where(eq(serviceCategories.slug, "support_monthly"))
      .limit(1);

    const supProdId = await createServiceProduct(
      db,
      {
        categoryId: supCat!.id,
        slug: "stage9-support-120",
        name: "Aylık 120 Dk Destek",
        description: "Test destek paketi",
        priceKurus: 100_000,
        vatDisplayMode: "excluded_note",
        revisionLimit: null,
        pageLimit: null,
        supportMinutes: 120,
        extraMinutesAmount: null,
        isActive: true,
        shopierProductRef: "SHP-SUP-120",
        shopierCheckoutUrl: "https://www.shopier.com/ShowProductNew/products.php?id=9010",
        includedFeatures: [],
        excludedFeatures: [],
      },
      { userId: adminId, role: "admin" },
    );

    const ord = await createPokOrderForCustomer(db, adapter, {
      customerId: c1.customer.id,
      customerCode: c1.customerCode,
      customerEmail: c1.user.email,
      productId: supProdId,
    });

    const mockApiClient: IShopierApiClient = {
      isConfigured: () => true,
      async listOrders() {
        return [];
      },
      async checkConnectionReadOnly() {
        return {
          configured: true,
          authOk: true,
          ok: true,
          catalogApiReady: true,
          ordersListReady: true,
          singleOrderEndpointReady: true,
          singleOrderVerificationStatus: "verified" as const,
          singleOrderFieldsValid: true,
          pokOrderMatchingVerified: true,
          paymentVerificationReady: true,
          webhookReadReady: true,
          ordersRead: { ok: true, status: 200, errorCode: null },
          webhooksRead: { ok: true, status: 200, errorCode: null, count: 0 },
          productsRead: { ok: true, status: 200, errorCode: null },
          shopOwnerRead: { ok: true, status: 200, errorCode: null },
          ordersStatus: 200,
          webhooksStatus: 200,
          productsStatus: 200,
          shopOwnerStatus: 200,
          webhookCount: 0,
          checkedAtIso: new Date().toISOString(),
          message: "OK",
        };
      },
      async fetchOrderById(id: string) {
        if (id !== "990011") return null;
        return {
          id: "990011",
          paymentStatus: "paid",
          status: "unfulfilled",
          currency: "TRY",
          totals: { total: "1000.00" },
          note: `POK Sipariş ${ord.orderCode}`,
          shippingInfo: { email: c1.user.email },
          lineItems: [{ productId: "SHP-SUP-120", title: "Aylık 120 Dk", quantity: 1 }],
        };
      },
      async fetchRefundById(refundId: string) {
        if (refundId === "RF-PARTIAL") {
          return {
            id: "RF-PARTIAL",
            orderId: "990011",
            status: "succeeded",
            currency: "TRY",
            total: "300.00",
          };
        }
        return {
          id: "RF-FULL",
          orderId: "990011",
          status: "succeeded",
          currency: "TRY",
          total: "700.00",
        };
      },
    };

    const webhookToken = "test-webhook-secret-token";
    const bodyOrder = JSON.stringify({ event: "order.created", data: { id: "990011" } });
    const sigOrder = computeShopierWebhookSignature(bodyOrder, webhookToken);

    // Aynı bildirim 2 kez gönderilse de tek hak tanımlanır
    const res1 = await processShopierWebhook(db, {
      request: new Request("https://pok.com.tr/api/webhooks/shopier", {
        method: "POST",
        headers: { "shopier-signature": sigOrder },
      }),
      rawBody: bodyOrder,
      webhookToken,
      apiClient: mockApiClient,
    });
    const res2 = await processShopierWebhook(db, {
      request: new Request("https://pok.com.tr/api/webhooks/shopier", {
        method: "POST",
        headers: { "shopier-signature": sigOrder },
      }),
      rawBody: bodyOrder,
      webhookToken,
      apiClient: mockApiClient,
    });

    expect(res1.processingStatus).toBe("processed");
    expect(res2.processingStatus).toBe("duplicate");
    expect(await db.select().from(supportEntitlements)).toHaveLength(1);

    // Müşteri 25 dakika kullanır
    const ded = await adapter.deductSupportMinutesAtomic({
      customerId: c1.customer.id,
      minutesToDeduct: 25,
      idempotencyKey: "pre-refund-usage",
      reasonType: "session_deduction",
      note: "İade öncesi kullanım",
      actorUserId: adminId,
    });
    expect(ded.ok).toBe(true);

    // Kısmi iade (300 TL): hak aktif kalır ve audit incelemesi yazılır
    const bodyPartial = JSON.stringify({
      event: "refund.succeeded",
      data: { id: "RF-PARTIAL", orderId: "990011", status: "succeeded", total: "300.00" },
    });
    const resPartial = await processShopierWebhook(db, {
      request: new Request("https://pok.com.tr/api/webhooks/shopier", {
        method: "POST",
        headers: { "shopier-signature": computeShopierWebhookSignature(bodyPartial, webhookToken) },
      }),
      rawBody: bodyPartial,
      webhookToken,
      apiClient: mockApiClient,
    });
    expect(resPartial.processingStatus).toBe("processed");
    const [entAfterPartial] = await db.select().from(supportEntitlements);
    expect(entAfterPartial?.status).toBe("active");
    expect(entAfterPartial?.usedMinutes).toBe(25);

    // Kalan tutar tam iadeyi tamamlar (300 + 700 = 1000 TL -> refunded):
    // Aktif hak 'revoked' olur ancak kullanılmış 25 dakika ve usage geçmişi korunur!
    const bodyFull = JSON.stringify({
      event: "refund.succeeded",
      data: { id: "RF-FULL", orderId: "990011", status: "succeeded", total: "700.00" },
    });
    await processShopierWebhook(db, {
      request: new Request("https://pok.com.tr/api/webhooks/shopier", {
        method: "POST",
        headers: { "shopier-signature": computeShopierWebhookSignature(bodyFull, webhookToken) },
      }),
      rawBody: bodyFull,
      webhookToken,
      apiClient: mockApiClient,
    });
    const [entAfterFull] = await db.select().from(supportEntitlements);
    const [subAfterFull] = await db.select().from(subscriptions);
    expect(entAfterFull?.status).toBe("revoked");
    expect(entAfterFull?.usedMinutes).toBe(25);
    expect(subAfterFull?.status).toBe("cancelled");
    expect((await db.select().from(supportUsage)).length).toBeGreaterThanOrEqual(2);
  });

  it("9-10. Destek oturumu atomik tamamlama: yetersiz bakiyede geri alma, çift ücretlendirme ve negatif bakiye engeli", async () => {
    useTempDb();
    const { adapter, db } = getLocalDatabase();
    const adminId = await seedAdmin();
    const c1 = await createVerifiedCustomer("mins9@example.com", "Dakika Müşterisi");

    await grantSupportEntitlementByAdmin(db, {
      customerId: c1.customer.id,
      totalMinutes: 20,
      reason: "Aşama 9 bakiye testi",
      actorUserId: adminId,
      actorRole: "admin",
    });

    const ticket = await createCustomerTicket(db, adapter, {
      customerId: c1.customer.id,
      customerCode: c1.customerCode,
      userId: c1.user.id,
      category: "anydesk",
      subject: "AnyDesk destek testi",
      description: "Eşzamanlı oturum ve negatif bakiye kontrolü.",
    });

    const sessId = await startSupportSessionByStaff(db, {
      ticketId: ticket.ticketId,
      channel: "anydesk",
      actorUserId: adminId,
      actorRole: "admin",
    });

    // Açık kalan oturumlar yönetim özetinde görünür
    const overviewOpen = await listSupportOverviewForStaff(db);
    expect(overviewOpen.openSessions).toHaveLength(1);
    expect(overviewOpen.openSessions[0]?.session.id).toBe(sessId);

    // 1) Yetersiz bakiye (30 dk > 20 dk): oturum 'completed' durumuna YARI KALMAZ, geri alınır!
    await expect(
      completeSupportSessionByStaff(db, adapter, {
        sessionId: sessId,
        explicitMinutes: 30,
        billMinutes: true,
        actorUserId: adminId,
        actorRole: "admin",
      }),
    ).rejects.toThrow("Bakiye negatif olamaz");

    const [sessAfterFail] = await db
      .select()
      .from(supportSessions)
      .where(eq(supportSessions.id, sessId));
    expect(sessAfterFail?.status).toBe("active");
    expect(sessAfterFail?.billingSettled).toBe(false);

    // 2) Aynı oturuma eşzamanlı iki tamamlama çağrısı (15 dk): sadece 1 kez 15 dk düşülür
    const settleCalls = await Promise.all([
      completeSupportSessionByStaff(db, adapter, {
        sessionId: sessId,
        explicitMinutes: 15,
        billMinutes: true,
        actorUserId: adminId,
        actorRole: "admin",
      }),
      completeSupportSessionByStaff(db, adapter, {
        sessionId: sessId,
        explicitMinutes: 15,
        billMinutes: true,
        actorUserId: adminId,
        actorRole: "admin",
      }),
    ]);

    expect(settleCalls.filter((r) => !r.duplicate)).toHaveLength(1);
    expect((await getCustomerSupportBalance(db, c1.customer.id)).remainingMinutes).toBe(5);

    // 3) Kalan 5 dk üzerine eşzamanlı iki 4 dk düşüm denemesi -> yalnızca 1'i başarılı, bakiye >= 0!
    const dedCalls = await Promise.all([
      adapter.deductSupportMinutesAtomic({
        customerId: c1.customer.id,
        minutesToDeduct: 4,
        idempotencyKey: "race-ded-1",
        reasonType: "admin_adjustment",
        note: "Eşzamanlı 1",
      }),
      adapter.deductSupportMinutesAtomic({
        customerId: c1.customer.id,
        minutesToDeduct: 4,
        idempotencyKey: "race-ded-2",
        reasonType: "admin_adjustment",
        note: "Eşzamanlı 2",
      }),
    ]);
    expect(dedCalls.filter((r) => r.ok)).toHaveLength(1);
    expect(dedCalls.filter((r) => !r.ok)).toHaveLength(1);
    expect((await getCustomerSupportBalance(db, c1.customer.id)).remainingMinutes).toBe(1);
  });

  it("11-12. Dosya yükleme telafi silme / delete reconciliation ve outbox bildirim yeniden denemesi", async () => {
    useTempDb();
    const { adapter, db } = getLocalDatabase();
    const adminId = await seedAdmin();
    const c1 = await createVerifiedCustomer("files-notif@example.com", "Dosya Bildirim");
    const storage = new InMemoryPrivateStorageAdapter();

    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const proj = await createProjectRecord(db, {
      customerId: c1.customer.id,
      title: "Dosya Tutarlılık Projesi",
      actorUserId: adminId,
      actorRole: "admin",
    });

    // A) Fiziksel depolama yazımı başarısız olursa kayıt 'upload_failed' kalır; aktif listeye düşmez
    const origPut = storage.put.bind(storage);
    storage.put = async () => {
      throw new Error("Simulated R2 write failure");
    };
    await expect(
      uploadPrivateFile(db, storage, {
        fileName: "rapor.pdf",
        declaredMime: "application/pdf",
        bytes: pdfBytes,
        scope: "project_delivery",
        projectId: proj.projectId,
        actorUserId: adminId,
        actorRole: "admin",
      }),
    ).rejects.toThrow("Simulated R2 write failure");

    expect(await listPrivateFilesForCustomer(db, c1.customer.id)).toHaveLength(0);
    const invAfterPutFail = await inspectPrivateFileReconciliation(db, storage, "admin");
    expect(invAfterPutFail.files.some((f) => f.status === "upload_failed")).toBe(true);
    const recUploadFail = await reconcilePendingPrivateFiles(db, storage);
    expect(recUploadFail.reconciled).toBe(1);
    expect(await db.select().from(privateFiles)).toHaveLength(0);

    // B) Storage yazımı başarılı ancak aktivasyon/audit adımı başarısız olursa 'upload_pending' kalır; reconciliation yakalar
    storage.put = origPut;
    await expect(
      uploadPrivateFile(db, storage, {
        fileName: "audit-fail.pdf",
        declaredMime: "application/pdf",
        bytes: pdfBytes,
        scope: "project_delivery",
        projectId: proj.projectId,
        actorUserId: adminId,
        actorRole: "admin",
        atomicOptions: { injectFailureAtStep: 1 },
      }),
    ).rejects.toThrow("Enjekte edilen atomik işlem hatası");

    const invPending = await inspectPrivateFileReconciliation(db, storage, "admin");
    expect(invPending.files.some((f) => f.status === "upload_pending")).toBe(true);
    await db.delete(privateFiles);

    // C) Başarılı yükleme + silme sırasında DB adımı başarısız olursa 'delete_pending' kalır ve reconcile temizler
    const uploaded = await uploadPrivateFile(db, storage, {
      fileName: "teslim.pdf",
      declaredMime: "application/pdf",
      bytes: pdfBytes,
      scope: "project_delivery",
      projectId: proj.projectId,
      actorUserId: adminId,
      actorRole: "admin",
    });

    await expect(
      deletePrivateFileAuthorized(db, storage, {
        fileId: uploaded.fileId,
        actorUserId: adminId,
        actorRole: "admin",
        atomicOptions: { injectFailureAtStep: 0 },
      }),
    ).rejects.toThrow("Enjekte edilen atomik işlem hatası");

    // Aktif listelerde ve indirmede görünmemeli
    expect(await listPrivateFilesForCustomer(db, c1.customer.id)).toHaveLength(0);
    const dlCheck = await downloadPrivateFileAuthorized(db, storage, {
      fileId: uploaded.fileId,
      actorUserId: c1.user.id,
      actorRole: "customer",
      actorCustomerId: c1.customer.id,
    });
    expect(dlCheck.ok).toBe(false);

    // Reconciliation temizler ve audit log yazar
    const rec = await reconcilePendingPrivateFiles(db, storage);
    expect(rec.reconciled).toBe(1);
    expect(await db.select().from(privateFiles)).toHaveLength(0);

    // C) Notification Outbox: aynı eventKey iki kez eklenmez; sağlayıcı hatasında retry_scheduled olur, sonra gönderilir
    const eventKey = `test:notif:${proj.projectId}`;
    await adapter.executeAtomic([
      buildOutboxNotificationStep({
        userId: c1.user.id,
        channel: "email",
        templateKey: "project_ready",
        eventKey,
        payload: { projectId: proj.projectId },
      }),
      buildOutboxNotificationStep({
        userId: c1.user.id,
        channel: "email",
        templateKey: "project_ready",
        eventKey,
        payload: { projectId: proj.projectId },
      }),
    ]);

    const notifRows = await db.select().from(notifications);
    const matchingNotifs = notifRows.filter((n) => n.eventKey === eventKey);
    expect(matchingNotifs).toHaveLength(1);

    const failRes = await dispatchPendingNotifications(db, {
      async send() {
        return { ok: false, errorCode: "E_SMTP_TEMP" };
      },
    });
    expect(failRes.scheduledRetry).toBeGreaterThanOrEqual(1);

    await retryNotificationByAdmin(db, matchingNotifs[0]!.id);
    const okRes = await dispatchPendingNotifications(db, {
      async send() {
        return { ok: true };
      },
    });
    expect(okRes.sent).toBeGreaterThanOrEqual(1);
    const [sentRow] = await db
      .select()
      .from(notifications)
      .where(eq(notifications.id, matchingNotifs[0]!.id));
    expect(sentRow?.status).toBe("sent");
  });

  it("14. D1 Adaptör Eşdeğerliliği: gerçek Miniflare D1 üzerinde atomik geri alma ve eşzamanlı revizyon sınırı", async () => {
    const proxy = await getPlatformProxy<WorkerEnv>({
      configPath: "wrangler.jsonc",
      persist: false,
    });
    try {
      const d1 = proxy.env.DB;
      await applyDrizzleMigrationsToD1(d1);
      const d1Adapter = new D1DatabaseAdapter(d1, "cloudflare-d1-stage9");
      await d1Adapter.ensureBaseSeeded();
      const db = d1Adapter.db;

      const adminRes = await ensureInitialAdminAccount({
        adapter: d1Adapter,
        email: "admin-d1-s9@example.com",
        password: "AdminD1Stage9Password!",
        firstName: "D1",
        lastName: "Admin",
      });

      // D1 üzerinde müşteri ve web tasarım siparişi (limit=1) oluştur
      const nowMs = Date.now();
      const userId = crypto.randomUUID();
      await d1Adapter.executeAtomic([
        {
          sql: `INSERT INTO users (id, name, first_name, last_name, email, email_verified, role, account_status, created_at, updated_at)
                VALUES (?, 'D1 Müşteri', 'D1', 'Müşteri', 'd1cust@example.com', 1, 'customer', 'active', ?, ?)`,
          params: [userId, nowMs, nowMs],
        },
      ]);
      const customerCode = await d1Adapter.assignCustomerCode(userId);
      const [cust] = await db.select().from(customers).where(eq(customers.userId, userId)).limit(1);

      // Fault injection on D1 batch(): step 1 hatasında proje de D1'de oluşturulmamalı!
      await expect(
        createProjectRecord(db, {
          customerId: cust!.id,
          title: "D1 Rollback Testi",
          actorUserId: adminRes.userId,
          actorRole: "admin",
          atomicOptions: { injectFailureAtStep: 1 },
        }),
      ).rejects.toThrow();
      expect(await db.select().from(projects)).toHaveLength(0);

      const [webCat] = await db
        .select()
        .from(serviceCategories)
        .where(eq(serviceCategories.slug, "web_design"))
        .limit(1);

      const prodId = await createServiceProduct(
        db,
        {
          categoryId: webCat!.id,
          slug: "d1-cap-1",
          name: "D1 Tek Revizyon",
          description: "D1 testi",
          priceKurus: 120_000,
          vatDisplayMode: "excluded_note",
          revisionLimit: 1,
          pageLimit: 3,
          supportMinutes: null,
          extraMinutesAmount: null,
          isActive: true,
          shopierProductRef: "D1-CAP-1",
          shopierCheckoutUrl: "https://www.shopier.com/ShowProductNew/products.php?id=9911",
          includedFeatures: [],
          excludedFeatures: [],
        },
        { userId: adminRes.userId, role: "admin" },
      );

      const ord = await createPokOrderForCustomer(db, d1Adapter, {
        customerId: cust!.id,
        customerCode,
        customerEmail: "d1cust@example.com",
        productId: prodId,
      });

      const proj = await createProjectRecord(db, {
        customerId: cust!.id,
        pokOrderId: ord.orderId,
        title: "D1 Revizyon Sınır Testi",
        status: "preview_ready",
        actorUserId: adminRes.userId,
        actorRole: "admin",
      });

      // D1 üzerinde eşzamanlı 2 revizyon isteği -> limit=1 olduğundan yalnızca 1'i başarılı olur!
      const d1Revs = await Promise.allSettled([
        requestCustomerProjectRevision(db, {
          projectId: proj.projectId,
          customerId: cust!.id,
          userId,
          requestNotes: "D1 birinci eşzamanlı revizyon denemesi.",
        }),
        requestCustomerProjectRevision(db, {
          projectId: proj.projectId,
          customerId: cust!.id,
          userId,
          requestNotes: "D1 ikinci eşzamanlı revizyon denemesi.",
        }),
      ]);
      expect(d1Revs.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(d1Revs.filter((r) => r.status === "rejected")).toHaveLength(1);
      expect(await db.select().from(revisions)).toHaveLength(1);

      // R2 Storage smoke kontrolü
      const r2Storage = new R2PrivateStorageAdapter(proxy.env.FILES);
      const uploaded = await uploadPrivateFile(db, r2Storage, {
        fileName: "d1-r2-test.pdf",
        declaredMime: "application/pdf",
        bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]),
        scope: "project_delivery",
        projectId: proj.projectId,
        actorUserId: adminRes.userId,
        actorRole: "admin",
      });
      expect(uploaded.fileId).toBeTruthy();
    } finally {
      await proxy.dispose();
    }
  }, 30_000);

  it("15. Sipariş idempotency kapsamlı senaryoları, manuel eşleştirme hata enjeksiyonu ve Shopier API bağlantı kontrolü", async () => {
    useTempDb();
    const { adapter, db } = getLocalDatabase();
    const adminId = await seedAdmin();
    const c1 = await createVerifiedCustomer("idem1@example.com", "Idem Bir");
    const c2 = await createVerifiedCustomer("idem2@example.com", "Idem İki");

    const [supCat] = await db
      .select()
      .from(serviceCategories)
      .where(eq(serviceCategories.slug, "support_monthly"))
      .limit(1);

    const prod1 = await createServiceProduct(
      db,
      {
        categoryId: supCat!.id,
        slug: "idem-prod-1",
        name: "Idem Paket 1",
        description: "Test",
        priceKurus: 100_000,
        vatDisplayMode: "excluded_note",
        revisionLimit: null,
        pageLimit: null,
        supportMinutes: 120,
        extraMinutesAmount: null,
        isActive: true,
        shopierProductRef: "IDEM-1",
        shopierCheckoutUrl: "https://www.shopier.com/ShowProductNew/products.php?id=9981",
        includedFeatures: [],
        excludedFeatures: [],
      },
      { userId: adminId, role: "admin" },
    );

    const prod2 = await createServiceProduct(
      db,
      {
        categoryId: supCat!.id,
        slug: "idem-prod-2",
        name: "Idem Paket 2",
        description: "Test",
        priceKurus: 200_000,
        vatDisplayMode: "excluded_note",
        revisionLimit: null,
        pageLimit: null,
        supportMinutes: 240,
        extraMinutesAmount: null,
        isActive: true,
        shopierProductRef: "IDEM-2",
        shopierCheckoutUrl: "https://www.shopier.com/ShowProductNew/products.php?id=9982",
        includedFeatures: [],
        excludedFeatures: [],
      },
      { userId: adminId, role: "admin" },
    );

    // 1) Aynı idempotency anahtarıyla eşzamanlı iki istek -> tek sipariş döner
    const idemKey = "stage9-idem-order-key-00001";
    const [o1, o2] = await Promise.all([
      createPokOrderForCustomer(db, adapter, {
        customerId: c1.customer.id,
        customerCode: c1.customerCode,
        customerEmail: c1.user.email,
        productId: prod1,
        idempotencyKey: idemKey,
      }),
      createPokOrderForCustomer(db, adapter, {
        customerId: c1.customer.id,
        customerCode: c1.customerCode,
        customerEmail: c1.user.email,
        productId: prod1,
        idempotencyKey: idemKey,
      }),
    ]);
    expect(o1.orderId).toBe(o2.orderId);
    expect(await db.select().from(orders)).toHaveLength(1);

    // 2) Aynı anahtar farklı kullanıcı tarafından kullanılırsa reddedilir
    await expect(
      createPokOrderForCustomer(db, adapter, {
        customerId: c2.customer.id,
        customerCode: c2.customerCode,
        customerEmail: c2.user.email,
        productId: prod1,
        idempotencyKey: idemKey,
      }),
    ).rejects.toThrow("farklı bir hesap veya paket");

    // 3) Aynı anahtar aynı kullanıcı tarafından farklı ürünle gönderilirse reddedilir
    await expect(
      createPokOrderForCustomer(db, adapter, {
        customerId: c1.customer.id,
        customerCode: c1.customerCode,
        customerEmail: c1.user.email,
        productId: prod2,
        idempotencyKey: idemKey,
      }),
    ).rejects.toThrow("farklı bir hesap veya paket");

    // 4) Manuel eşleştirme ortasında atomik hata oluşursa sipariş paid olmaz ve hak tanımlanmaz
    const mockShopier: IShopierApiClient = {
      isConfigured: () => true,
      async listOrders() {
        return [];
      },
      async fetchRefundById() {
        return null;
      },
      async checkConnectionReadOnly() {
        return {
          configured: true,
          authOk: true,
          ok: true,
          catalogApiReady: true,
          ordersListReady: true,
          singleOrderEndpointReady: true,
          singleOrderVerificationStatus: "verified" as const,
          singleOrderFieldsValid: true,
          pokOrderMatchingVerified: true,
          paymentVerificationReady: true,
          webhookReadReady: true,
          ordersRead: { ok: true, status: 200, errorCode: null },
          webhooksRead: { ok: true, status: 200, errorCode: null, count: 0 },
          productsRead: { ok: true, status: 200, errorCode: null },
          shopOwnerRead: { ok: true, status: 200, errorCode: null },
          ordersStatus: 200,
          webhooksStatus: 200,
          productsStatus: 200,
          shopOwnerStatus: 200,
          webhookCount: 0,
          checkedAtIso: new Date().toISOString(),
          message: "OK",
        };
      },
      async fetchOrderById(id: string) {
        if (id !== "SHP-FAULT-1") return null;
        return {
          id: "SHP-FAULT-1",
          paymentStatus: "paid",
          status: "unfulfilled",
          currency: "TRY",
          totals: { total: "1000.00" },
          note: `Sipariş ${o1.orderCode}`,
          shippingInfo: { email: c1.user.email },
          lineItems: [{ productId: "IDEM-1", title: "Idem Paket 1", quantity: 1 }],
        };
      },
    };

    await expect(
      adminVerifyAndLinkOrderManual(db, {
        targetPokOrderId: o1.orderId,
        shopierOrderId: "SHP-FAULT-1",
        evidenceRef: "EVIDENCE-001",
        reason: "Hata enjeksiyonu testi",
        actorUserId: adminId,
        actorRole: "admin",
        apiClient: mockShopier,
        atomicOptions: { injectFailureAtStep: 1 },
      }),
    ).rejects.toThrow("Enjekte edilen atomik işlem hatası");

    const [ordAfterFault] = await db.select().from(orders).where(eq(orders.id, o1.orderId));
    expect(ordAfterFault?.status).toBe("pending_payment");
    expect(await db.select().from(payments)).toHaveLength(0);
    expect(await db.select().from(supportEntitlements)).toHaveLength(0);

    // 5) Gerçek başarı sonrası tekrar çağrılırsa ikinci hak oluşmaz
    await adminVerifyAndLinkOrderManual(db, {
      targetPokOrderId: o1.orderId,
      shopierOrderId: "SHP-FAULT-1",
      evidenceRef: "EVIDENCE-001",
      reason: "Doğrulanmış eşleştirme",
      actorUserId: adminId,
      actorRole: "admin",
      apiClient: mockShopier,
    });
    expect(await db.select().from(supportEntitlements)).toHaveLength(1);

    // 6) PAT tanımlı değilken salt-okunur bağlantı kontrolü güvenli şekilde configured=false döner
    const prevPat = process.env.SHOPIER_PAT;
    delete process.env.SHOPIER_PAT;
    try {
      const conn = await getShopierApiClient().checkConnectionReadOnly();
      expect(conn.configured).toBe(false);
      expect(conn.ok).toBe(false);
    } finally {
      if (prevPat !== undefined) process.env.SHOPIER_PAT = prevPat;
    }
  });

  it("16. Shopier endpoint-bazlı bağlantı kontrolü (PAT eksik/geçersiz/403/200), eksik ürün ID engeli ve ham body imza doğrulaması", async () => {
    useTempDb();
    const { adapter, db } = getLocalDatabase();
    const adminId = await seedAdmin();
    const c1 = await createVerifiedCustomer("shp16@example.com", "Shopier Test");
    const prevPat = process.env.SHOPIER_PAT;
    const prevFetch = globalThis.fetch;

    try {
      // A) PAT geçersiz (401 across all endpoints) -> authOk=false, ok=false
      process.env.SHOPIER_PAT = "dummy-invalid-pat-for-unit-test";
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ error: "unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        })) as typeof fetch;

      const unauthRes = await getShopierApiClient().checkConnectionReadOnly();
      expect(unauthRes.configured).toBe(true);
      expect(unauthRes.authOk).toBe(false);
      expect(unauthRes.ok).toBe(false);
      expect(unauthRes.ordersStatus).toBe(401);

      // B) Orders=200, Webhooks=200, Products=403, Shop/Owner=200 -> authOk=true ANCAK products 403 olduğu için ok=false!
      //    Ayrıca /shop/owner içindeki kişisel veriler sonuca kesinlikle sızmaz.
      globalThis.fetch = (async (input: string | URL | Request) => {
        const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (urlStr.includes("/orders")) {
          return new Response("[]", { status: 200 });
        }
        if (urlStr.includes("/webhooks")) {
          return new Response(JSON.stringify([{ id: "wh-1" }]), { status: 200 });
        }
        if (urlStr.includes("/products")) {
          return new Response(JSON.stringify({ error: "forbidden" }), { status: 403 });
        }
        if (urlStr.includes("/shop/owner")) {
          return new Response(
            JSON.stringify({
              id: 12345,
              firstName: "GIZLI_AD",
              lastName: "GIZLI_SOYAD",
              bankAccount: "TR0000000000000",
            }),
            { status: 200 },
          );
        }
        return new Response("{}", { status: 404 });
      }) as typeof fetch;

      const partialRes = await getShopierApiClient().checkConnectionReadOnly();
      expect(partialRes.authOk).toBe(true);
      expect(partialRes.ok).toBe(false);
      expect(partialRes.catalogApiReady).toBe(false);
      expect(partialRes.ordersListReady).toBe(true);
      // Gerçek sipariş yokken tekil sipariş doğrulaması beklemede kalır; sahte ID üretilmez!
      expect(partialRes.singleOrderVerificationStatus).toBe("pending_no_real_order");
      expect(partialRes.singleOrderFieldsValid).toBe(false);
      expect(partialRes.paymentVerificationReady).toBe(false);
      expect(partialRes.webhookReadReady).toBe(true);
      expect(partialRes.ordersRead.ok).toBe(true);
      expect(partialRes.webhooksRead.ok).toBe(true);
      expect(partialRes.webhooksRead.count).toBe(1);
      expect(partialRes.productsRead).toEqual({ ok: false, status: 403, errorCode: "forbidden" });
      expect(partialRes.shopOwnerRead.ok).toBe(true);
      const serialized = JSON.stringify(partialRes);
      expect(serialized).not.toContain("GIZLI_AD");
      expect(serialized).not.toContain("TR0000000000000");

      // C) Tüm 4 endpoint 200 döndüğünde ok=true olur
      globalThis.fetch = (async (input: string | URL | Request) => {
        const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (urlStr.includes("/products")) return new Response("[]", { status: 200 });
        if (urlStr.includes("/orders")) return new Response("[]", { status: 200 });
        if (urlStr.includes("/webhooks")) return new Response("[]", { status: 200 });
        if (urlStr.includes("/shop/owner")) return new Response(JSON.stringify({ id: 1 }), { status: 200 });
        return new Response("{}", { status: 404 });
      }) as typeof fetch;

      const fullRes = await getShopierApiClient().checkConnectionReadOnly();
      expect(fullRes.ok).toBe(true);
      expect(fullRes.authOk).toBe(true);
      expect(fullRes.ordersListReady).toBe(true);
      expect(fullRes.singleOrderVerificationStatus).toBe("pending_no_real_order");
      expect(fullRes.paymentVerificationReady).toBe(false);

      // C2) Shopier'de ilgisiz bir sipariş bulunması rastgele GET /orders/{id} okumasına yol açmaz;
      //     tekil sipariş ve POK eşleştirmesi yine beklemede kalır.
      let fetchedSingleOrderPath = false;
      globalThis.fetch = (async (input: string | URL | Request) => {
        const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (urlStr.includes("/orders/ord-unrelated-99")) {
          fetchedSingleOrderPath = true;
          return new Response("{}", { status: 200 });
        }
        if (urlStr.includes("/orders")) return new Response(JSON.stringify([{ id: "ord-unrelated-99" }]), { status: 200 });
        if (urlStr.includes("/products")) return new Response(JSON.stringify({ error: "forbidden" }), { status: 403 });
        if (urlStr.includes("/webhooks")) return new Response("[]", { status: 200 });
        if (urlStr.includes("/shop/owner")) return new Response(JSON.stringify({ id: 1 }), { status: 200 });
        return new Response("{}", { status: 404 });
      }) as typeof fetch;

      const unrelatedRes = await getShopierApiClient().checkConnectionReadOnly();
      expect(fetchedSingleOrderPath).toBe(false);
      expect(unrelatedRes.ordersListReady).toBe(true);
      expect(unrelatedRes.catalogApiReady).toBe(false);
      expect(unrelatedRes.singleOrderEndpointReady).toBe(false);
      expect(unrelatedRes.singleOrderVerificationStatus).toBe("pending_no_real_order");
      expect(unrelatedRes.pokOrderMatchingVerified).toBe(false);
      expect(unrelatedRes.paymentVerificationReady).toBe(false);

      // C3) validateShopierOrderResponse: eksik alan, yanlış ID, geçersiz durum, boş lineItems, sıfır tutar, yanlış para birimi reddedilir
      const { validateShopierOrderResponse } = await import("../app/server/services/shopier");
      expect(validateShopierOrderResponse(null, "100").valid).toBe(false);
      expect(
        validateShopierOrderResponse(
          {
            id: "999",
            paymentStatus: "paid",
            status: "unfulfilled",
            currency: "TRY",
            totals: { total: "100.00" },
            lineItems: [{ productId: "p1", title: "Paket", quantity: 1 }],
          },
          "100",
        ).valid,
      ).toBe(false);
      expect(
        validateShopierOrderResponse(
          {
            id: "100",
            paymentStatus: "weird_status",
            status: "unfulfilled",
            currency: "TRY",
            totals: { total: "100.00" },
            lineItems: [{ productId: "p1", title: "Paket", quantity: 1 }],
          },
          "100",
        ).valid,
      ).toBe(false);
      expect(
        validateShopierOrderResponse(
          {
            id: "100",
            paymentStatus: "paid",
            status: "unfulfilled",
            currency: "TRY",
            totals: { total: "100.00" },
            lineItems: [],
          },
          "100",
        ).valid,
      ).toBe(false);
      expect(
        validateShopierOrderResponse(
          {
            id: "100",
            paymentStatus: "paid",
            status: "unfulfilled",
            currency: "TRY",
            totals: { total: "0.00" },
            lineItems: [{ productId: "p1", title: "Paket", quantity: 1 }],
          },
          "100",
        ).valid,
      ).toBe(false);
      expect(
        validateShopierOrderResponse(
          {
            id: "100",
            paymentStatus: "paid",
            status: "unfulfilled",
            currency: "INVALID",
            totals: { total: "100.00" },
            lineItems: [{ productId: "p1", title: "Paket", quantity: 1 }],
          },
          "100",
        ).valid,
      ).toBe(false);
      expect(
        validateShopierOrderResponse(
          {
            id: "100",
            paymentStatus: "paid",
            status: "unfulfilled",
            currency: "TRY",
            totals: { total: "1500.00" },
            lineItems: [{ productId: "p1", title: "Paket", quantity: 1 }],
          },
          "100",
        ),
      ).toEqual({ valid: true, totalKurus: 150000 });

      // C4) Sipariş notu referans ayıklama: eksik, geçersiz veya birden fazla ORD-... asla otomatik eşleşmez
      const { extractPokOrderCodeFromNote } = await import("../app/server/services/shopier");
      expect(extractPokOrderCodeFromNote(null)).toEqual({ code: null, ambiguous: false });
      expect(extractPokOrderCodeFromNote("ORD-2026-12")).toEqual({ code: null, ambiguous: false });
      expect(extractPokOrderCodeFromNote("ORD-2026-000001 ve ORD-2026-000002")).toEqual({
        code: null,
        ambiguous: true,
      });
      expect(extractPokOrderCodeFromNote("Sipariş notu: ord-2026-000001")).toEqual({
        code: "ORD-2026-000001",
        ambiguous: false,
      });

      // D) shopierProductRef eksik olan pakette sipariş başlatılamaz & non-Shopier URL reddedilir
      expect(sanitizeShopierCheckoutUrl("https://evil.example.com/pay")).toBeNull();
      expect(sanitizeShopierCheckoutUrl("https://www.shopier.com/123456")).toBe(
        "https://www.shopier.com/123456",
      );

      const [supCat] = await db
        .select()
        .from(serviceCategories)
        .where(eq(serviceCategories.slug, "support_monthly"))
        .limit(1);
      const missingRefProd = await createServiceProduct(
        db,
        {
          categoryId: supCat!.id,
          slug: "no-ref-pkg",
          name: "Ürün ID Eksik Paket",
          description: "Test",
          priceKurus: 100_000,
          vatDisplayMode: "excluded_note",
          revisionLimit: null,
          pageLimit: null,
          supportMinutes: 120,
          extraMinutesAmount: null,
          isActive: true,
          shopierProductRef: null,
          shopierCheckoutUrl: "https://www.shopier.com/123456",
          includedFeatures: [],
          excludedFeatures: [],
        },
        { userId: adminId, role: "admin" },
      );

      await expect(
        createPokOrderForCustomer(db, adapter, {
          customerId: c1.customer.id,
          customerCode: c1.customerCode,
          customerEmail: c1.user.email,
          productId: missingRefProd,
        }),
      ).rejects.toThrow("ürün kimliği (ID)");

      // E) Ham body değiştirildiğinde webhook HMAC-SHA256 imzası reddedilir
      const rawBody = JSON.stringify({ event: "order.created", data: { id: "1001" } });
      const sig = computeShopierWebhookSignature(rawBody, "wh-secret-2026");
      expect(verifyShopierWebhookSignature(rawBody, sig, "wh-secret-2026")).toBe(true);
      expect(verifyShopierWebhookSignature(rawBody + " ", sig, "wh-secret-2026")).toBe(false);
      expect(verifyShopierWebhookSignature(rawBody, "non-hex-sig", "wh-secret-2026")).toBe(false);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevPat === undefined) delete process.env.SHOPIER_PAT;
      else process.env.SHOPIER_PAT = prevPat;
    }
  });

  it("17. Merkezi paket kataloğu: boş fiyatlarla başlangıç paketleri, boş fiyatta sipariş engeli ve snapshot koruması", async () => {
    useTempDb();
    const { adapter, db } = getLocalDatabase();
    const adminId = await seedAdmin();
    const c1 = await createVerifiedCustomer("pkg17@example.com", "Paket Test");
    const { listServiceProductsWithDetails, updateServiceProduct } = await import(
      "../app/server/repositories/packageRepository"
    );
    const { serviceProductSnapshots } = await import("../app/server/db/schema");

    const seeded = await listServiceProductsWithDetails(db);
    expect(seeded.length).toBeGreaterThanOrEqual(4);
    for (const pkg of seeded) {
      expect(pkg.priceKurus).toBeNull();
      expect(pkg.discountedPriceKurus).toBeNull();
      expect(pkg.shopierProductRef).toBeNull();
      expect(pkg.shopierCheckoutUrl).toBeNull();
      expect(pkg.catalogStatus).toBe("pending_config");
      // Fiyatı boş pakette sipariş başlatılamaz
      await expect(
        createPokOrderForCustomer(db, adapter, {
          customerId: c1.customer.id,
          customerCode: c1.customerCode,
          customerEmail: c1.user.email,
          productId: pkg.id,
        }),
      ).rejects.toThrow("fiyatı henüz belirlenmediği");
    }

    // Yönetici fiyat + Shopier alanı girdiğinde sipariş oluşturulabilir ve sonraki fiyat değişimi snapshot'ı bozmaz
    const target = seeded[0]!;
    await updateServiceProduct(
      db,
      target.id,
      {
        categoryId: target.categoryId,
        slug: target.slug,
        name: target.name,
        description: target.description,
        detailedDescription: target.detailedDescription,
        priceKurus: 250_000,
        discountedPriceKurus: null,
        currency: "TRY",
        vatDisplayMode: target.vatDisplayMode,
        revisionLimit: target.revisionLimit,
        pageLimit: target.pageLimit,
        supportMinutes: target.supportMinutes,
        extraMinutesAmount: target.extraMinutesAmount,
        iconName: target.iconName,
        sortOrder: target.sortOrder,
        isFeatured: target.isFeatured,
        catalogStatus: "active",
        isActive: true,
        shopierProductRef: "shp-pkg-17",
        shopierCheckoutUrl: "https://www.shopier.com/171717",
        includedFeatures: target.includedFeatures,
        excludedFeatures: target.excludedFeatures,
      },
      { userId: adminId, role: "admin" },
    );

    const created = await createPokOrderForCustomer(db, adapter, {
      customerId: c1.customer.id,
      customerCode: c1.customerCode,
      customerEmail: c1.user.email,
      productId: target.id,
    });

    // Sonradan fiyat güncellenir -> eski sipariş snapshot fiyatı 250_000 olarak korunur
    await updateServiceProduct(
      db,
      target.id,
      {
        categoryId: target.categoryId,
        slug: target.slug,
        name: target.name,
        description: target.description,
        detailedDescription: target.detailedDescription,
        priceKurus: 390_000,
        discountedPriceKurus: null,
        currency: "TRY",
        vatDisplayMode: target.vatDisplayMode,
        revisionLimit: target.revisionLimit,
        pageLimit: target.pageLimit,
        supportMinutes: target.supportMinutes,
        extraMinutesAmount: target.extraMinutesAmount,
        iconName: target.iconName,
        sortOrder: target.sortOrder,
        isFeatured: target.isFeatured,
        catalogStatus: "active",
        isActive: true,
        shopierProductRef: "shp-pkg-17",
        shopierCheckoutUrl: "https://www.shopier.com/171717",
        includedFeatures: target.includedFeatures,
        excludedFeatures: target.excludedFeatures,
      },
      { userId: adminId, role: "admin" },
    );

    const [snap] = await db
      .select()
      .from(serviceProductSnapshots)
      .where(eq(serviceProductSnapshots.orderId, created.orderId))
      .limit(1);
    expect(snap?.priceKurus).toBe(250_000);
  });
});
