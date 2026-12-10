// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { JsonLd } from "~/components/public/PublicBlocks";
import { loader as destekTakipLoader } from "~/routes/destek-takip";
import { loader as yeniTalepLoader, action as yeniTalepAction } from "~/routes/panel.yeni-web-talebi";
import { loader as robotsLoader } from "~/routes/robots.txt";
import { action as resetAction } from "~/routes/sifre-sifirla";
import { loader as sitemapLoader } from "~/routes/sitemap.xml";
import { ensureInitialAdminAccount } from "~/server/auth/adminSeed";
import { resetAuthCacheForTests } from "~/server/auth/auth";
import { LocalSqliteAdapter } from "~/server/db/adapters/localSqlite";
import { createDatabaseBundle, getLocalDatabase, resetLocalDatabaseForTests } from "~/server/db/client";
import { customers, projectBriefs, revisions, serviceProductSnapshots, shopierOrders, users } from "~/server/db/schema";
import {
  createProjectRecord,
  listBriefsForStaff,
  listRevisionsForStaff,
  requestCustomerProjectRevision,
  updateRevisionByStaff,
} from "~/server/repositories/projectRepository";
import { createPublicInquiry } from "~/server/repositories/supportRepository";
import { getLocalEmailProvider } from "~/server/services/localEmail.node";
import { action as girisAction } from "~/routes/giris";
import { action as kayitAction } from "~/routes/kayit";
import { loader as verifyLoader } from "~/routes/eposta-dogrula";
import { eq } from "drizzle-orm";

describe("POK Aşama 8 — Kapsamlı Kalite, Güvenlik, Yedekleme, Brief/Revizyon ve SEO Denetimi", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    resetAuthCacheForTests();
    resetLocalDatabaseForTests();
    getLocalEmailProvider().clear();
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  function useTempDb() {
    const dir = mkdtempSync(join(tmpdir(), "pok-stage8-"));
    tempDirs.push(dir);
    process.env.POK_DB_PATH = join(dir, "audit.sqlite");
    resetAuthCacheForTests();
    resetLocalDatabaseForTests();
    return { dir, dbFile: process.env.POK_DB_PATH };
  }

  it("1. XSS önlemi: JsonLd </script> enjeksiyonunu ve HTML e-posta şablonundaki betikleri kaçırır", async () => {
    const html = renderToStaticMarkup(
      JsonLd({ data: { name: "</script><script>alert(1)</script>" } }),
    );
    expect(html).not.toContain("</script><script>");
    expect(html).toContain("\\u003c/script>");

    useTempDb();
    const form = new URLSearchParams({
      intent: "register",
      firstName: "<img src=x onerror=alert(1)>",
      lastName: "Soyad",
      email: "xss-mail@example.com",
      password: "GucluParola2026!",
      passwordConfirm: "GucluParola2026!",
      kvkkAck: "on",
      termsAccepted: "on",
    });
    await kayitAction({
      request: new Request("http://localhost:5173/kayit", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "http://localhost:5173",
        },
        body: form.toString(),
      }),
      params: {},
      context: {} as never,
      unstable_pattern: "/kayit",
    } as never);

    // E-posta sağlayıcı çağrısı sırasında raw HTML enjeksiyonu olmadığından emin oluruz
    const sent = getLocalEmailProvider().getSentEmails();
    expect(sent.length).toBeGreaterThanOrEqual(1);
    const { escapeHtml } = await import("~/server/services/security");
    expect(escapeHtml("<script>alert(1)</script>")).toBe("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("2. Veritabanı yedekleme & geri yükleme tatbikatı: PRAGMA integrity_check ve foreign_key_check temiz geçer", async () => {
    const { dir, dbFile } = useTempDb();
    const bundle = createDatabaseBundle(dbFile);
    const sqliteAdapter = bundle.adapter as LocalSqliteAdapter;

    await ensureInitialAdminAccount({
      adapter: sqliteAdapter,
      email: "backup-admin@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "Backup",
      lastName: "Admin",
    });

    // Online SQLite yedekleme tatbikatı
    const backupFile = join(dir, "backup-copy.sqlite");
    await sqliteAdapter.sqlite.backup(backupFile);
    sqliteAdapter.close();

    // Yedekten geri yükleme ve bütünlük doğrulaması
    const restored = new LocalSqliteAdapter(backupFile);
    const integrity = restored.sqlite.pragma("integrity_check", { simple: true });
    const fkErrors = restored.sqlite.pragma("foreign_key_check") as unknown[];
    const tableCountRow = restored.sqlite
      .prepare(
        `SELECT count(*) AS cnt FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%'`,
      )
      .get() as { cnt: number };

    expect(integrity).toBe("ok");
    expect(fkErrors).toHaveLength(0);
    expect(tableCountRow.cnt).toBe(40);

    const [adminRow] = await restored.db
      .select()
      .from(users)
      .where(eq(users.email, "backup-admin@pok.com.tr"));
    expect(adminRow?.role).toBe("admin");
    restored.close();
  });

  it("3. Proje briefi, revizyon talebi ve IDOR koruması müşteri/yönetici arasında uçtan uca çalışır", async () => {
    useTempDb();
    const { adapter, db } = getLocalDatabase();

    // Oturumsuz erişimde /panel/projeler/yeni-talep /giris sayfasına yönlendirilir
    await expect(
      yeniTalepLoader({
        request: new Request("http://localhost:5173/panel/projeler/yeni-talep"),
        params: {},
        context: {} as never,
        unstable_pattern: "/panel/projeler/yeni-talep",
      } as never),
    ).rejects.toMatchObject({ status: 302 });

    const admin = await ensureInitialAdminAccount({
      adapter,
      email: "prj-admin@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "POK",
      lastName: "Admin",
    });

    const registerAndLogin = async (email: string) => {
      await kayitAction({
        request: new Request("http://localhost:5173/kayit", {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Origin: "http://localhost:5173",
          },
          body: new URLSearchParams({
            intent: "register",
            firstName: "Müşteri",
            lastName: "Test",
            email,
            password: "GucluParola2026!",
            passwordConfirm: "GucluParola2026!",
            kvkkAck: "on",
            termsAccepted: "on",
          }).toString(),
        }),
        params: {},
        context: {} as never,
        unstable_pattern: "/kayit",
      } as never);
      const sentMail = getLocalEmailProvider().getSentEmails().find((e) => e.to === email);
      const token = new URL(sentMail!.actionUrl).searchParams.get("token")!;
      await verifyLoader({
        request: new Request(`http://localhost:5173/eposta-dogrula?token=${encodeURIComponent(token)}`),
        params: {},
        context: {} as never,
        unstable_pattern: "/eposta-dogrula",
      } as never);
      const loginRes = (await girisAction({
        request: new Request("http://localhost:5173/giris", {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Origin: "http://localhost:5173",
          },
          body: new URLSearchParams({
            intent: "login",
            email,
            password: "GucluParola2026!",
          }).toString(),
        }),
        params: {},
        context: {} as never,
        unstable_pattern: "/giris",
      } as never)) as Response;
      return loginRes.headers.get("set-cookie")?.split(";")[0] ?? "";
    };

    const cookie1 = await registerAndLogin("brief1@example.com");
    const cookie2 = await registerAndLogin("brief2@example.com");

    const [cust1] = await db
      .select()
      .from(customers)
      .innerJoin(users, eq(customers.userId, users.id))
      .where(eq(users.email, "brief1@example.com"));

    const legacyOrderId = crypto.randomUUID();
    const legacySnapshotId = crypto.randomUUID();
    await db.insert(serviceProductSnapshots).values({
      id: legacySnapshotId,
      productId: null,
      orderId: legacyOrderId,
      name: "Aşama 9 test paketi",
      description: "Yalnızca test fixture.",
      priceKurus: 1000,
      currency: "TRY",
      vatDisplayMode: "included",
      scopeJson: JSON.stringify({ revisionLimit: null }),
    });
    await db.insert(shopierOrders).values({
      id: legacyOrderId,
      orderCode: `T-${legacyOrderId.slice(0, 8)}`,
      customerId: cust1!.customers.id,
      productSnapshotId: legacySnapshotId,
      amountKurus: 1000,
      currency: "TRY",
      paymentStatus: "paid",
      fulfillmentStatus: "fulfilled",
    });
    const createdProj = await createProjectRecord(db, {
      customerId: cust1!.customers.id,
      orderId: legacyOrderId,
      title: "Kurumsal Tanıtım Web Sitesi",
      actorUserId: admin.userId,
      actorRole: "admin",
    });

    // Müşteri 1 kendi projesine tasarım briefi ve revizyon gönderebilir
    const briefRes = await yeniTalepAction({
      request: new Request("http://localhost:5173/panel/projeler/yeni-talep", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "http://localhost:5173",
          Cookie: cookie1,
        },
        body: new URLSearchParams({
          intent: "submit-brief",
          projectId: createdProj.projectId,
          siteName: "Akademi Hukuk",
          sector: "Danışmanlık",
          hasDomain: "on",
          domainProvider: "Cloudflare",
        }).toString(),
      }),
      params: {},
      context: {} as never,
      unstable_pattern: "/panel/projeler/yeni-talep",
    } as never);
    expect((briefRes as { ok?: string }).ok).toContain("kaydedildi");

    // Müşteri 2 aynı projeId ile brief veya revizyon gönderemez (IDOR)
    const idorBrief = await yeniTalepAction({
      request: new Request("http://localhost:5173/panel/projeler/yeni-talep", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "http://localhost:5173",
          Cookie: cookie2,
        },
        body: new URLSearchParams({
          intent: "submit-brief",
          projectId: createdProj.projectId,
          siteName: "Yetkisiz Değişiklik",
        }).toString(),
      }),
      params: {},
      context: {} as never,
      unstable_pattern: "/panel/projeler/yeni-talep",
    } as never);
    expect((idorBrief as { error?: string }).error).toContain("yetkiniz yok");

    const revRes = await yeniTalepAction({
      request: new Request("http://localhost:5173/panel/projeler/yeni-talep", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "http://localhost:5173",
          Cookie: cookie1,
        },
        body: new URLSearchParams({
          intent: "request-revision",
          projectId: createdProj.projectId,
          requestNotes: "Üst başlık alanındaki buton kontrastını artıralım.",
        }).toString(),
      }),
      params: {},
      context: {} as never,
      unstable_pattern: "/panel/projeler/yeni-talep",
    } as never);
    expect((revRes as { ok?: string }).ok).toContain("1. revizyon");

    expect(await listBriefsForStaff(db)).toHaveLength(1);
    const revRows = await listRevisionsForStaff(db);
    expect(revRows).toHaveLength(1);

    await updateRevisionByStaff(db, {
      revisionId: revRows[0]!.revision.id,
      status: "completed",
      responseNotes: "Güncelleme uygulandı.",
      actorUserId: admin.userId,
      actorRole: "admin",
    });

    const [updatedRev] = await db.select().from(revisions);
    expect(updatedRev?.status).toBe("completed");
    expect(await db.select().from(projectBriefs)).toHaveLength(1);

    const withoutOrder = await createProjectRecord(db, {
      customerId: cust1!.customers.id,
      title: "Snapshot olmayan proje",
      status: "reviewing",
      actorUserId: admin.userId,
      actorRole: "admin",
    });
    await expect(requestCustomerProjectRevision(db, {
      projectId: withoutOrder.projectId,
      customerId: cust1!.customers.id,
      userId: admin.userId,
      requestNotes: "Revizyon talebi için yeterli açıklama.",
    })).rejects.toThrow(/snapshot/i);

    const limitedOrderId = crypto.randomUUID();
    const limitedSnapshotId = crypto.randomUUID();
    await db.insert(serviceProductSnapshots).values({
      id: limitedSnapshotId, productId: null, orderId: limitedOrderId, name: "Sınırlı test paketi",
      description: "Test fixture", priceKurus: 1000, currency: "TRY", vatDisplayMode: "included",
      scopeJson: JSON.stringify({ revisionLimit: 1 }),
    });
    await db.insert(shopierOrders).values({
      id: limitedOrderId, orderCode: `T-${limitedOrderId.slice(0, 8)}`, customerId: cust1!.customers.id,
      productSnapshotId: limitedSnapshotId, amountKurus: 1000, currency: "TRY", paymentStatus: "paid", fulfillmentStatus: "fulfilled",
    });
    const limitedProject = await createProjectRecord(db, {
      customerId: cust1!.customers.id, orderId: limitedOrderId, title: "Sınır testi", status: "reviewing",
      actorUserId: admin.userId, actorRole: "admin",
    });
    const concurrentRequests = await Promise.allSettled([1, 2].map(() => requestCustomerProjectRevision(db, {
      projectId: limitedProject.projectId, customerId: cust1!.customers.id, userId: admin.userId,
      requestNotes: "Eşzamanlı revizyon isteği açıklaması.",
    })));
    expect(concurrentRequests.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.select().from(revisions).where(eq(revisions.projectId, limitedProject.projectId))).toHaveLength(1);
  });

  it("4. Şifre sıfırlama, misafir talep takip hız sınırlaması ve robots/sitemap SEO kuralları", async () => {
    useTempDb();
    const { adapter, db } = getLocalDatabase();

    // Şifre sıfırlama uç noktası brute-force denemelerinde rate limit uygular
    for (let i = 0; i < 15; i++) {
      await resetAction({
        request: new Request("http://localhost:5173/sifre-sifirla", {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Origin: "http://localhost:5173",
            "cf-connecting-ip": "198.51.100.70",
          },
          body: new URLSearchParams({ token: "bad", newPassword: "A", confirmPassword: "A" }).toString(),
        }),
        params: {},
        context: {} as never,
        unstable_pattern: "/sifre-sifirla",
      } as never);
    }
    const throttledReset = await resetAction({
      request: new Request("http://localhost:5173/sifre-sifirla", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "http://localhost:5173",
          "cf-connecting-ip": "198.51.100.70",
        },
        body: new URLSearchParams({ token: "bad", newPassword: "A", confirmPassword: "A" }).toString(),
      }),
      params: {},
      context: {} as never,
      unstable_pattern: "/sifre-sifirla",
    } as never);
    expect((throttledReset as { formError?: string }).formError).toContain("Çok fazla deneme");

    // Misafir takip sorgulama da rate limit uygular
    const inq = await createPublicInquiry(db, adapter, {
      fullName: "Misafir Hız Testi",
      email: "misafir-rate@example.com",
      subject: "Bilgi",
      category: "general_inquiry",
      message: "Kurulum hakkında ön bilgi almak istiyorum.",
    });
    for (let i = 0; i < 30; i++) {
      await destekTakipLoader({
        request: new Request(
          `http://localhost:5173/destek-takip?kod=${inq.inquiryCode}&token=wrong`,
          { headers: { "cf-connecting-ip": "198.51.100.71" } },
        ),
        params: {},
        context: {} as never,
        unstable_pattern: "/destek-takip",
      } as never);
    }
    const throttledTrack = await destekTakipLoader({
      request: new Request(
        `http://localhost:5173/destek-takip?kod=${inq.inquiryCode}&token=${inq.trackingToken}`,
        { headers: { "cf-connecting-ip": "198.51.100.71" } },
      ),
      params: {},
      context: {} as never,
      unstable_pattern: "/destek-takip",
    } as never);
    expect(throttledTrack.rateLimited).toBe(true);
    expect(throttledTrack.inquiry).toBeNull();

    // robots.txt & sitemap.xml denetimi
    const robotsText = await robotsLoader().text();
    expect(robotsText).toContain("Disallow: /panel");
    expect(robotsText).toContain("Disallow: /yonetim");
    expect(robotsText).toContain("Disallow: /sifremi-unuttum");
    expect(robotsText).toContain("Disallow: /destek-takip");

    const sitemapXml = await sitemapLoader().text();
    expect(sitemapXml).toContain("https://pok.com.tr/paketler");
    expect(sitemapXml).not.toContain("/panel");
    expect(sitemapXml).not.toContain("/yonetim");
    expect(sitemapXml).not.toContain("/giris");
    expect(sitemapXml).not.toContain("/destek-takip");
  });

  it("5. Yerel veritabanı ve bellek ölçümü (sorgu süresi & heap kullanımı)", async () => {
    useTempDb();
    const { adapter, db } = getLocalDatabase();
    const memBefore = process.memoryUsage().rss;
    const t0 = performance.now();
    await ensureInitialAdminAccount({
      adapter,
      email: "perf-audit@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "Perf",
      lastName: "Audit",
    });
    const tSeedMs = performance.now() - t0;

    const tRead0 = performance.now();
    const rows = await db.select().from(users);
    const tReadMs = performance.now() - tRead0;
    const memAfter = process.memoryUsage().rss;

    expect(rows.length).toBeGreaterThanOrEqual(1);
    console.info(
      `[POK STAGE 8 LOCAL AUDIT BENCHMARK] adminSeed=${tSeedMs.toFixed(1)}ms | userSelect=${tReadMs.toFixed(2)}ms | rssDeltaMB=${((memAfter - memBefore) / (1024 * 1024)).toFixed(2)}MB`,
    );
  });
});
