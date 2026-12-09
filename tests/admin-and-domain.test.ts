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
import { hasPermission } from "~/server/auth/rbac";
import {
  createDatabaseBundle,
  getLocalDatabase,
  resetLocalDatabaseForTests,
} from "~/server/db/client";
import {
  auditLogs,
  customers,
  serviceCategories,
  serviceProductSnapshots,
  shopierOrders,
  users,
} from "~/server/db/schema";
import {
  changeUserRoleByAdmin,
  getCustomerDetail,
  listCustomers,
  reactivateCustomerAccount,
  revokeUserSessionsByAdmin,
  softDeleteCustomerAccount,
} from "~/server/repositories/customerRepository";
import { getAdminDashboardMetrics, listAuditLogs } from "~/server/repositories/dashboardRepository";
import {
  createProductSnapshot,
  createServiceProduct,
  updateServiceProduct,
} from "~/server/repositories/packageRepository";
import { createProjectRecord, getProjectHistory } from "~/server/repositories/projectRepository";
import { getLocalEmailProvider } from "~/server/services/localEmail.node";
import { action as girisAction } from "~/routes/giris";
import { action as kayitAction } from "~/routes/kayit";
import { loader as verifyLoader } from "~/routes/eposta-dogrula";
import { action as panelAction } from "~/routes/panel.section";
import { loader as yonetimLayoutLoader } from "~/routes/yonetim.layout";
import { loader as yonetimIndexLoader } from "~/routes/yonetim.index";
import { loader as yonetimMusterilerLoader } from "~/routes/yonetim.musteriler";
import {
  action as yonetimDetayAction,
  loader as yonetimDetayLoader,
} from "~/routes/yonetim.musteri-detay";
import {
  action as yonetimPaketAction,
  loader as yonetimPaketLoader,
} from "~/routes/yonetim.paketler";
import { action as yonetimProjeAction } from "~/routes/yonetim.projeler";
import {
  action as yonetimAyarlarAction,
  loader as yonetimAyarlarLoader,
} from "~/routes/yonetim.ayarlar";
import { loader as yonetimAuditLoader } from "~/routes/yonetim.guvenlik-kayitlari";

let tempDir: string;
let dbFile: string;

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
      lastName: "Kullanıcı",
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

describe("POK Aşama 4 — Yönetici Paneli, RBAC, Domain DB & Migration Testleri (20 Senaryo)", () => {
  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "pok-stage4-test-"));
    dbFile = join(tempDir, "stage4.sqlite");
    process.env.POK_DB_PATH = dbFile;
    process.env.BETTER_AUTH_URL = "http://localhost:5173";
    delete process.env.BETTER_AUTH_SECRET;
    resetAuthCacheForTests();
    resetLocalDatabaseForTests();
    getLocalEmailProvider().clear();
    getLocalEmailProvider().setSimulateFailure(false);
  });

  afterEach(() => {
    resetAuthCacheForTests();
    resetLocalDatabaseForTests();
    getLocalEmailProvider().clear();
    rmSync(tempDir, { recursive: true, force: true });
    delete process.env.POK_DB_PATH;
  });

  it("1-3. Admin giriş yapabilir; Customer 403 alır; Support yetkileri sınırlıdır", async () => {
    const { adapter, db } = getLocalDatabase();

    // Idempotent ilk admin bootstrap
    const first = await ensureInitialAdminAccount({
      adapter,
      email: "admin@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "POK",
      lastName: "Yönetici",
    });
    const second = await ensureInitialAdminAccount({
      adapter,
      email: "admin@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "POK",
      lastName: "Yönetici",
    });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.userId).toBe(first.userId);

    // 1. Admin giriş
    const adminLoginRes = (await girisAction({
      request: makePostRequest("http://localhost:5173/giris", {
        intent: "login",
        email: "admin@pok.com.tr",
        password: "AdminSifre2026!",
      }),
      params: {},
      context: {},
      unstable_pattern: "/giris",
    } as never)) as Response;
    expect(adminLoginRes.status).toBe(302);
    const adminCookie = extractCookieHeader(adminLoginRes);

    const layoutOk = await yonetimLayoutLoader({
      request: new Request("http://localhost:5173/yonetim", { headers: { Cookie: adminCookie } }),
      params: {},
      context: {},
      unstable_pattern: "/yonetim",
    } as never);
    expect(layoutOk.adminContext.user.role).toBe("admin");

    const dashboardOk = await yonetimIndexLoader({
      request: new Request("http://localhost:5173/yonetim", { headers: { Cookie: adminCookie } }),
      params: {},
      context: {},
      unstable_pattern: "/yonetim",
    } as never);
    expect(dashboardOk.metrics.totalCustomers).toBeGreaterThanOrEqual(1);

    // 2. Customer admin paneline erişemez (403)
    const custCookie = await registerVerifyAndLogin("musteri1@example.com");
    await expect(
      yonetimLayoutLoader({
        request: new Request("http://localhost:5173/yonetim", { headers: { Cookie: custCookie } }),
        params: {},
        context: {},
        unstable_pattern: "/yonetim",
      } as never),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      yonetimIndexLoader({
        request: new Request("http://localhost:5173/yonetim", { headers: { Cookie: custCookie } }),
        params: {},
        context: {},
        unstable_pattern: "/yonetim",
      } as never),
    ).rejects.toMatchObject({ status: 403 });

    // 3. Support yetkileri sınırlıdır
    const supportCookie = await registerVerifyAndLogin("destek@example.com");
    const [supportUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, "destek@example.com"));
    await changeUserRoleByAdmin(db, {
      targetUserId: supportUser!.id,
      newRole: "support",
      actorUserId: first.userId,
      actorRole: "admin",
    });

    expect(hasPermission("support", "manage_tickets")).toBe(true);
    expect(hasPermission("support", "manage_appointments")).toBe(true);
    expect(hasPermission("support", "view_audit_logs_limited")).toBe(true);
    expect(hasPermission("support", "manage_package_prices")).toBe(false);
    expect(hasPermission("support", "change_roles")).toBe(false);
    expect(hasPermission("support", "manage_settings")).toBe(false);
    expect(hasPermission("support", "view_customers")).toBe(false);
    expect(hasPermission("support", "view_customers", new Set(["view_customers"]))).toBe(true);

    // Support sınırlı audit logu görebilir (ipHash ve detailsJson maskeli) ama ayarları/müşterileri göremez
    const supportAudit = await yonetimAuditLoader({
      request: new Request("http://localhost:5173/yonetim/guvenlik-kayitlari", {
        headers: { Cookie: supportCookie },
      }),
      params: {},
      context: {},
      unstable_pattern: "/yonetim/guvenlik-kayitlari",
    } as never);
    expect(supportAudit.limitedView).toBe(true);
    expect(supportAudit.logs[0]?.detailsJson).toBeNull();

    await expect(
      yonetimAyarlarLoader({
        request: new Request("http://localhost:5173/yonetim/ayarlar", {
          headers: { Cookie: supportCookie },
        }),
        params: {},
        context: {},
        unstable_pattern: "/yonetim/ayarlar",
      } as never),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      yonetimMusterilerLoader({
        request: new Request("http://localhost:5173/yonetim/musteriler", {
          headers: { Cookie: supportCookie },
        }),
        params: {},
        context: {},
        unstable_pattern: "/yonetim/musteriler",
      } as never),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("4-11 & 18. Müşteri listesi, arama/filtre, detay, askıya alma/giriş engeli, oturum iptali, rol değiştirme ve IDOR/self-escalation engeli", async () => {
    const { adapter, db } = getLocalDatabase();
    const adminSeed = await ensureInitialAdminAccount({
      adapter,
      email: "root-admin@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "Root",
      lastName: "Admin",
    });
    const adminLoginRes = (await girisAction({
      request: makePostRequest("http://localhost:5173/giris", {
        intent: "login",
        email: "root-admin@pok.com.tr",
        password: "AdminSifre2026!",
      }),
      params: {},
      context: {},
      unstable_pattern: "/giris",
    } as never)) as Response;
    const adminCookie = extractCookieHeader(adminLoginRes);

    const custACookie = await registerVerifyAndLogin("ahmet@example.com");
    await registerVerifyAndLogin("mehmet@example.com");

    const [ahmetUser] = await db.select().from(users).where(eq(users.email, "ahmet@example.com"));
    const [mehmetUser] = await db.select().from(users).where(eq(users.email, "mehmet@example.com"));

    // 4-5. Müşteri listesi, arama, müşteri numarasıyla arama ve durum filtresi
    const allList = await listCustomers(db, { page: 1, pageSize: 20 });
    expect(allList.total).toBeGreaterThanOrEqual(3);

    const searchByEmail = await listCustomers(db, { search: "ahmet@example.com" });
    expect(searchByEmail.rows.length).toBe(1);
    const ahmetCode = searchByEmail.rows[0]!.customerCode!;
    expect(ahmetCode).toMatch(/^M-\d+$/);

    const searchByCode = await listCustomers(db, { search: ahmetCode });
    expect(searchByCode.rows[0]?.email).toBe("ahmet@example.com");

    // 6. Müşteri detayı
    const detail = await getCustomerDetail(db, ahmetUser!.id);
    expect(detail?.account.customerCode).toBe(ahmetCode);
    expect(detail?.consents.length).toBeGreaterThanOrEqual(2);
    expect(detail?.sessions.length).toBe(1);

    // 7-8. Hesap askıya alma -> oturumu düşer ve tekrar giriş yapamaz
    await yonetimDetayAction({
      request: makePostRequest(
        `http://localhost:5173/yonetim/musteriler/${ahmetUser!.id}`,
        { intent: "suspend", reason: "Ödeme/kullanım incelemesi" },
        adminCookie,
      ),
      params: { userId: ahmetUser!.id },
      context: {},
      unstable_pattern: "/yonetim/musteriler/:userId",
    } as never);

    const afterSuspend = await getCustomerDetail(db, ahmetUser!.id);
    expect(afterSuspend?.account.accountStatus).toBe("suspended");
    expect(afterSuspend?.account.suspendedReason).toBe("Ödeme/kullanım incelemesi");
    expect(afterSuspend?.sessions.length).toBe(0);

    const blockedLogin = await girisAction({
      request: makePostRequest("http://localhost:5173/giris", {
        intent: "login",
        email: "ahmet@example.com",
        password: "GucluSifre123!",
      }),
      params: {},
      context: {},
      unstable_pattern: "/giris",
    } as never);
    expect((blockedLogin as { formError?: string }).formError).toContain("askıya");

    // Yeniden etkinleştirme -> tekrar giriş yapabilir
    await reactivateCustomerAccount(db, {
      targetUserId: ahmetUser!.id,
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });
    const reactivated = await getCustomerDetail(db, ahmetUser!.id);
    expect(reactivated?.account.accountStatus).toBe("active");

    // Askıya alınmadan önceki oturum (custACookie) iptal olduğu için artık /yonetim isteğinde oturum geçersizdir (302)
    await expect(
      yonetimDetayLoader({
        request: new Request(`http://localhost:5173/yonetim/musteriler/${mehmetUser!.id}`, {
          headers: { Cookie: custACookie },
        }),
        params: { userId: mehmetUser!.id },
        context: {},
        unstable_pattern: "/yonetim/musteriler/:userId",
      } as never),
    ).rejects.toMatchObject({ status: 302 });

    // Ahmet yeniden giriş yaptığında aktif customer oturumuyla /yonetim ve rol yükseltme 403 alır
    const ahmetReloginRes = (await girisAction({
      request: makePostRequest("http://localhost:5173/giris", {
        intent: "login",
        email: "ahmet@example.com",
        password: "GucluSifre123!",
      }),
      params: {},
      context: {},
      unstable_pattern: "/giris",
    } as never)) as Response;
    const ahmetActiveCookie = extractCookieHeader(ahmetReloginRes);

    // 9. Oturum iptali
    await revokeUserSessionsByAdmin(db, {
      targetUserId: mehmetUser!.id,
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });
    const mehmetDetail = await getCustomerDetail(db, mehmetUser!.id);
    expect(mehmetDetail?.sessions.length).toBe(0);

    // 10. Rol değiştirme
    await changeUserRoleByAdmin(db, {
      targetUserId: mehmetUser!.id,
      newRole: "support",
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });
    const mehmetUpdated = await getCustomerDetail(db, mehmetUser!.id);
    expect(mehmetUpdated?.account.role).toBe("support");

    // 11 & 18. Customer kendisini admin yapamaz ve başka müşterinin detayına erişemez (403)
    await expect(
      yonetimDetayLoader({
        request: new Request(`http://localhost:5173/yonetim/musteriler/${mehmetUser!.id}`, {
          headers: { Cookie: ahmetActiveCookie },
        }),
        params: { userId: mehmetUser!.id },
        context: {},
        unstable_pattern: "/yonetim/musteriler/:userId",
      } as never),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      yonetimDetayAction({
        request: makePostRequest(
          `http://localhost:5173/yonetim/musteriler/${ahmetUser!.id}`,
          { intent: "change-role", role: "admin" },
          ahmetActiveCookie,
        ),
        params: { userId: ahmetUser!.id },
        context: {},
        unstable_pattern: "/yonetim/musteriler/:userId",
      } as never),
    ).rejects.toMatchObject({ status: 403 });

    // Customer profil formundan role gönderse de admin olamaz
    await panelAction({
      request: makePostRequest(
        "http://localhost:5173/panel/profil",
        {
          intent: "update-profile",
          firstName: "Ahmet",
          lastName: "Yılmaz",
          role: "admin",
          userId: mehmetUser!.id,
        },
        ahmetActiveCookie,
      ),
      params: {},
      context: {},
      unstable_pattern: "/panel/profil",
    } as never);
    const [ahmetReCheck] = await db.select().from(users).where(eq(users.id, ahmetUser!.id));
    expect(ahmetReCheck?.role).toBe("customer");

    // Soft-delete müşteri kaydını fiziksel silmeden account_status = deleted yapar ve deletedAt yazar
    await softDeleteCustomerAccount(db, {
      targetUserId: mehmetUser!.id,
      reason: "Talep üzerine kapatma",
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });
    const [deletedUser] = await db.select().from(users).where(eq(users.id, mehmetUser!.id));
    const [preservedCust] = await db
      .select()
      .from(customers)
      .where(eq(customers.userId, mehmetUser!.id));
    expect(deletedUser?.accountStatus).toBe("deleted");
    expect(deletedUser?.deletedAt).toBeTruthy();
    expect(preservedCust?.customerCode).toBeTruthy();
  });

  it("12-17. Paket CRUD, geçmiş sipariş snapshot koruması, proje yönetimi, ayarlar ve audit log kayıtları", async () => {
    const { adapter, db } = getLocalDatabase();
    const adminSeed = await ensureInitialAdminAccount({
      adapter,
      email: "admin2@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "POK",
      lastName: "Admin",
    });
    const adminLoginRes = (await girisAction({
      request: makePostRequest("http://localhost:5173/giris", {
        intent: "login",
        email: "admin2@pok.com.tr",
        password: "AdminSifre2026!",
      }),
      params: {},
      context: {},
      unstable_pattern: "/giris",
    } as never)) as Response;
    const adminCookie = extractCookieHeader(adminLoginRes);

    await registerVerifyAndLogin("proje-musteri@example.com");
    const [custUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, "proje-musteri@example.com"));
    const [custRow] = await db.select().from(customers).where(eq(customers.userId, custUser!.id));

    const [webCat] = await db
      .select()
      .from(serviceCategories)
      .where(eq(serviceCategories.slug, "web_design"));
    expect(webCat).toBeDefined();

    // 12. Paket oluşturma (yönetici UI action + repository)
    await yonetimPaketAction({
      request: makePostRequest(
        "http://localhost:5173/yonetim/destek-paketleri",
        {
          intent: "create",
          categoryId: webCat!.id,
          slug: "kurumsal-baslangic",
          name: "Kurumsal Başlangıç Web Paketi",
          description: "Mobil uyumlu kurumsal tanıtım sitesi.",
          priceTl: "9500",
          vatDisplayMode: "included",
          pageLimit: "5",
          revisionLimit: "2",
          shopierProductRef: "SHP-KUR-1",
          isActive: "on",
          includedFeatures: "Mobil uyumlu arayüz\nTemel SEO",
          excludedFeatures: "Hosting ücreti dahil değildir",
        },
        adminCookie,
      ),
      params: {},
      context: {},
      unstable_pattern: "/yonetim/destek-paketleri",
    } as never);

    const pkgCreatedPage = await yonetimPaketLoader({
      request: new Request("http://localhost:5173/yonetim/destek-paketleri", {
        headers: { Cookie: adminCookie },
      }),
      params: {},
      context: {},
      unstable_pattern: "/yonetim/destek-paketleri",
    } as never);
    const createdPkg = pkgCreatedPage.products.find((p) => p.slug === "kurumsal-baslangic");
    expect(createdPkg?.priceKurus).toBe(950000);

    // İkinci paket için snapshot oluştur
    const secondPkgId = await createServiceProduct(
      db,
      {
        categoryId: webCat!.id,
        slug: "portfoy-paketi",
        name: "Portföy Paketi",
        description: "Kişisel portföy web sitesi.",
        priceKurus: 650000,
        currency: "TRY",
        vatDisplayMode: "included",
        pageLimit: 4,
        revisionLimit: 2,
        supportMinutes: null,
        extraMinutesAmount: null,
        shopierProductRef: "SHP-PRT-1",
        isActive: true,
        includedFeatures: ["Özel tasarım"],
        excludedFeatures: ["Alan adı dahil değildir"],
      },
      { userId: adminSeed.userId, role: "admin" },
    );

    const orderId = "ord-snap-1";
    const snapshotId = await createProductSnapshot(db, { productId: secondPkgId, orderId });
    await db.insert(shopierOrders).values({
      id: orderId,
      orderCode: "ORD-2026-000001",
      customerId: custRow!.id,
      productSnapshotId: snapshotId,
      amountKurus: 650000,
      currency: "TRY",
      paymentStatus: "paid",
      fulfillmentStatus: "pending_action",
    });

    // 13-14. Paket fiyatı güncellense dahi geçmiş sipariş snapshotı değişmez
    await updateServiceProduct(
      db,
      secondPkgId,
      {
        categoryId: webCat!.id,
        slug: "portfoy-paketi",
        name: "Portföy Paketi v2",
        description: "Güncel paket kapsamı.",
        priceKurus: 1490000,
        currency: "TRY",
        vatDisplayMode: "included",
        pageLimit: 7,
        revisionLimit: 3,
        supportMinutes: null,
        extraMinutesAmount: null,
        shopierProductRef: "SHP-PRT-1",
        isActive: true,
        includedFeatures: ["Güncel özellik"],
        excludedFeatures: [],
      },
      { userId: adminSeed.userId, role: "admin" },
    );

    const [snapshot] = await db
      .select()
      .from(serviceProductSnapshots)
      .where(eq(serviceProductSnapshots.id, snapshotId));
    expect(snapshot?.name).toBe("Portföy Paketi");
    expect(snapshot?.priceKurus).toBe(650000);

    // 15-16. Proje kaydı oluşturma ve durum geçişi
    const createdProj = await createProjectRecord(db, {
      customerId: custRow!.id,
      orderId,
      title: "Örnek Kurumsal Tanıtım Sitesi",
      notes: "Alan adı yönlendirme rehberliği verilecek.",
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });
    expect(createdProj.projectCode).toMatch(/^PRJ-\d+/);

    await yonetimProjeAction({
      request: makePostRequest(
        "http://localhost:5173/yonetim/projeler",
        {
          intent: "status",
          projectId: createdProj.projectId,
          toStatus: "designing",
          note: "Brief onaylandı, tasarıma geçildi.",
        },
        adminCookie,
      ),
      params: {},
      context: {},
      unstable_pattern: "/yonetim/projeler",
    } as never);

    const history = await getProjectHistory(db, createdProj.projectId);
    expect(history).toHaveLength(2);
    expect(history.map((h) => h.toStatus)).toContain("designing");

    // 17. Sistem ayarı güncelleme & dashboard metrikleri & audit log doğruluğu
    await yonetimAyarlarAction({
      request: makePostRequest(
        "http://localhost:5173/yonetim/ayarlar",
        {
          siteName: "POK.COM.TR",
          baseSupportMinutes: "120",
          appointmentDurationMin: "30",
          defaultCurrency: "TRY",
          packagesVisible: "on",
        },
        adminCookie,
      ),
      params: {},
      context: {},
      unstable_pattern: "/yonetim/ayarlar",
    } as never);

    const metrics = await getAdminDashboardMetrics(db);
    expect(metrics.totalProjects).toBe(1);
    expect(metrics.inProgressProjects).toBe(1);
    expect(metrics.activeServicePackages).toBe(2);

    const logs = await listAuditLogs(db, { limit: 50 });
    const actions = logs.map((l) => l.action);
    expect(actions).toContain("SERVICE_PRODUCT_CREATED");
    expect(actions).toContain("PACKAGE_PRICE_UPDATED");
    expect(actions).toContain("PROJECT_CREATED");
    expect(actions).toContain("PROJECT_STATUS_CHANGED");
    expect(actions).toContain("SYSTEM_SETTINGS_UPDATED");
  });

  it("19-20. Migration boş DB'de ve mevcut Aşama 3 verisini bozmadan çalışır", async () => {
    // 19. Boş veritabanı migrasyonu
    const emptyDbFile = join(tempDir, "empty-migration.sqlite");
    const emptyBundle = createDatabaseBundle(emptyDbFile);
    const categories = await emptyBundle.db.select().from(serviceCategories);
    expect(categories.length).toBe(4);
    emptyBundle.adapter.close();

    // 20. Önce Aşama 3 (0000) Drizzle migration uygula ve mevcut müşteri verisi ekle, sonra 0001 çalıştır
    const stage3MigrationsDir = join(tempDir, "stage3-migrations");
    mkdirSync(join(stage3MigrationsDir, "meta"), { recursive: true });
    copyFileSync(
      resolve(process.cwd(), "drizzle/0000_normal_strong_guy.sql"),
      join(stage3MigrationsDir, "0000_normal_strong_guy.sql"),
    );
    copyFileSync(
      resolve(process.cwd(), "drizzle/meta/0000_snapshot.json"),
      join(stage3MigrationsDir, "meta/0000_snapshot.json"),
    );
    const fullJournal = JSON.parse(
      readFileSync(resolve(process.cwd(), "drizzle/meta/_journal.json"), "utf8"),
    ) as { version: string; dialect: string; entries: Array<{ idx: number }> };
    writeFileSync(
      join(stage3MigrationsDir, "meta/_journal.json"),
      JSON.stringify({
        ...fullJournal,
        entries: fullJournal.entries.slice(0, 1),
      }),
    );

    const stage3DbFile = join(tempDir, "stage3-upgrade.sqlite");
    const rawSqlite = new Database(stage3DbFile);
    migrateBetterSqlite(drizzleBetterSqlite(rawSqlite), {
      migrationsFolder: stage3MigrationsDir,
    });

    const nowSec = Math.floor(Date.now() / 1000);
    rawSqlite
      .prepare(
        `INSERT INTO users (id, name, first_name, last_name, email, email_verified, role, account_status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, 'customer', 'active', ?, ?)`,
      )
      .run("u-stage3", "Zeynep Demir", "Zeynep", "Demir", "zeynep@example.com", nowSec, nowSec);

    rawSqlite
      .prepare(
        `INSERT INTO customer_sequences (key, current_val, updated_at) VALUES ('customer', 100001, ?)`,
      )
      .run(nowSec);

    rawSqlite
      .prepare(
        `INSERT INTO customers (id, user_id, customer_code, created_at, updated_at) VALUES (?, ?, 'M-100001', ?, ?)`,
      )
      .run("c-stage3", "u-stage3", nowSec, nowSec);

    rawSqlite
      .prepare(
        `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, created_at)
         VALUES ('log-s3', 'u-stage3', 'customer', 'EMAIL_VERIFIED', 'customer', 'M-100001', ?)`,
      )
      .run(nowSec);
    rawSqlite.close();

    // Şimdi Stage 4 bundle (0001 eklemeli migration otomatik uygular) aç
    const upgraded = createDatabaseBundle(stage3DbFile);
    const [existingUser] = await upgraded.db
      .select()
      .from(users)
      .where(eq(users.id, "u-stage3"));
    const [existingCust] = await upgraded.db
      .select()
      .from(customers)
      .where(eq(customers.userId, "u-stage3"));
    const [existingLog] = await upgraded.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.id, "log-s3"));
    const seededCategories = await upgraded.db.select().from(serviceCategories);

    expect(existingUser?.email).toBe("zeynep@example.com");
    expect(existingCust?.customerCode).toBe("M-100001");
    expect(existingLog?.action).toBe("EMAIL_VERIFIED");
    expect(seededCategories.length).toBe(4);
    upgraded.adapter.close();
  });
});
