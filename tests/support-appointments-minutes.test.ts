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
  appointments,
  auditLogs,
  customers,
  orders,
  publicInquiries,
  supportEntitlements,
  supportTickets,
  users,
} from "~/server/db/schema";
import {
  bookAppointmentForCustomer,
  cancelAppointmentByCustomer,
  createBlockedSlot,
  getAvailableBookingSlots,
  istanbulLocalToUtcMs,
  listAvailabilityRules,
  listCustomerAppointments,
  updateAvailabilityRule,
} from "~/server/repositories/appointmentRepository";
import { changeUserRoleByAdmin } from "~/server/repositories/customerRepository";
import { createPokOrderForCustomer } from "~/server/repositories/orderRepository";
import { createServiceProduct } from "~/server/repositories/packageRepository";
import { updateSystemSettings } from "~/server/repositories/settingsRepository";
import {
  adjustSupportMinutesByAdmin,
  completeSupportSessionByStaff,
  getCustomerSupportBalance,
  grantSupportEntitlementByAdmin,
  startSupportSessionByStaff,
} from "~/server/repositories/supportMinutesRepository";
import {
  addStaffTicketMessage,
  getCustomerTicketDetail,
  getPublicInquiryByCodeAndToken,
  getTicketDetailForStaff,
  managePublicInquiryByStaff,
  matchWhatsappConversationByStaff,
} from "~/server/repositories/supportRepository";
import { getLocalEmailProvider } from "~/server/services/localEmail.node";
import { loader as destekTakipLoader } from "~/routes/destek-takip";
import { action as girisAction } from "~/routes/giris";
import { action as iletisimAction, loader as iletisimLoader } from "~/routes/iletisim";
import { action as kayitAction } from "~/routes/kayit";
import { loader as verifyLoader } from "~/routes/eposta-dogrula";
import { loader as panelDestekDetailLoader } from "~/routes/panel.destek-detay";
import { action as panelDestekYeniAction } from "~/routes/panel.destek-yeni";
import { loader as panelDestekSuresiLoader } from "~/routes/panel.destek-suresi";
import { loader as panelOrderDetailLoader } from "~/routes/panel.siparis-detay";
import {
  action as yonetimCalismaAction,
} from "~/routes/yonetim.calisma-saatleri";
import {
  action as yonetimDakikaAction,
  loader as yonetimDakikaLoader,
} from "~/routes/yonetim.destek-dakikalari";
import { loader as yonetimDestekLoader } from "~/routes/yonetim.destek-talepleri";
import { loader as yonetimRandevuLoader } from "~/routes/yonetim.randevular";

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

describe("POK Aşama 6 — Destek Talepleri, Misafir Destek, WhatsApp, Randevu Takvimi ve 120 Dk Testleri", () => {
  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "pok-stage6-test-"));
    dbFile = join(tempDir, "stage6.sqlite");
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

  it("1-5 & Ek Gereksinimler: Destek talebi, IDOR, dahili not gizliliği, ücretsiz misafir talebi, manuel WhatsApp ve RBAC sınırları", async () => {
    const { adapter, db } = getLocalDatabase();
    const adminSeed = await ensureInitialAdminAccount({
      adapter,
      email: "admin6@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "POK",
      lastName: "Admin",
    });

    const cookieA = await registerVerifyAndLogin("musteria6@example.com");
    const cookieB = await registerVerifyAndLogin("musterib6@example.com");
    const supportCookie = await registerVerifyAndLogin("support6@example.com");

    const [supUser] = await db.select().from(users).where(eq(users.email, "support6@example.com"));
    await changeUserRoleByAdmin(db, {
      targetUserId: supUser!.id,
      newRole: "support",
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });

    const [custA] = await db
      .select()
      .from(customers)
      .innerJoin(users, eq(customers.userId, users.id))
      .where(eq(users.email, "musteria6@example.com"));

    // 1. Müşteri destek talebi oluşturabilir (dakika tüketmez)
    const createRes = (await panelDestekYeniAction({
      request: makePostRequest(
        "http://localhost:5173/panel/destek/yeni",
        {
          category: "setup_dns_email",
          priority: "high",
          subject: "Outlook IMAP/SMTP bağlantı hatası",
          description: "Windows 11 Outlook kurulumunda gönderim hatası alıyorum.",
        },
        cookieA,
      ),
      params: {},
      context: {},
      unstable_pattern: "/panel/destek/yeni",
    } as never)) as Response;
    expect(createRes.status).toBe(302);
    const ticketIdA = createRes.headers.get("Location")!.split("/").pop()!;

    // 2. Müşteri B, Müşteri A'nın talebini göremez (404 IDOR engeli)
    await expect(
      panelDestekDetailLoader({
        request: new Request(`http://localhost:5173/panel/destek/${ticketIdA}`, {
          headers: { Cookie: cookieB },
        }),
        params: { ticketId: ticketIdA },
        context: {},
        unstable_pattern: "/panel/destek/:ticketId",
      } as never),
    ).rejects.toMatchObject({ status: 404 });

    // 3. Support personeli dahili not ekler -> Müşteri tarafında KESİNLİKLE gösterilmez
    await addStaffTicketMessage(db, {
      ticketId: ticketIdA,
      body: "İÇ TAKİP: Müşterinin MX kaydı henüz yayılmamış, 1 saat sonra tekrar kontrol edilecek.",
      isInternalNote: true,
      actorUserId: supUser!.id,
      actorRole: "support",
    });
    await addStaffTicketMessage(db, {
      ticketId: ticketIdA,
      body: "Merhaba, DNS kayıtlarınızı inceliyoruz, birazdan dönüş yapacağız.",
      isInternalNote: false,
      actorUserId: supUser!.id,
      actorRole: "support",
    });

    const custView = await getCustomerTicketDetail(db, ticketIdA, custA!.customers.id);
    expect(custView?.messages.some((m) => m.body.includes("İÇ TAKİP"))).toBe(false);
    expect(custView?.messages.some((m) => m.body.includes("DNS kayıtlarınızı"))).toBe(true);

    const staffView = await getTicketDetailForStaff(db, ticketIdA);
    expect(staffView?.messages.some((m) => m.isInternalNote && m.body.includes("İÇ TAKİP"))).toBe(
      true,
    );

    // 4-5. RBAC: Customer /yonetim/destek-talepleri'ne giremez (403); Support girebilir ama dakika tanımlayamaz (403)
    await expect(
      yonetimDestekLoader({
        request: new Request("http://localhost:5173/yonetim/destek-talepleri", {
          headers: { Cookie: cookieA },
        }),
        params: {},
        context: {},
        unstable_pattern: "/yonetim/destek-talepleri",
      } as never),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      yonetimRandevuLoader({
        request: new Request("http://localhost:5173/yonetim/randevular", {
          headers: { Cookie: cookieA },
        }),
        params: {},
        context: {},
        unstable_pattern: "/yonetim/randevular",
      } as never),
    ).rejects.toMatchObject({ status: 403 });

    const supAllowed = await yonetimDestekLoader({
      request: new Request("http://localhost:5173/yonetim/destek-talepleri", {
        headers: { Cookie: supportCookie },
      }),
      params: {},
      context: {},
      unstable_pattern: "/yonetim/destek-talepleri",
    } as never);
    expect(supAllowed.tickets.length).toBeGreaterThanOrEqual(1);

    // Support dakika tanımlama / düzeltmede 403 alır
    await expect(
      yonetimDakikaAction({
        request: makePostRequest(
          "http://localhost:5173/yonetim/destek-dakikalari",
          {
            intent: "grant-entitlement",
            customerId: custA!.customers.id,
            totalMinutes: "120",
            reason: "Yetkisiz support denemesi",
          },
          supportCookie,
        ),
        params: {},
        context: {},
        unstable_pattern: "/yonetim/destek-dakikalari",
      } as never),
    ).rejects.toMatchObject({ status: 403 });

    // Support oturum ekranını görebilir (yönetici işlemleri UI'da gizli ve sunucuda kilitli)
    const supSessionView = await yonetimDakikaLoader({
      request: new Request("http://localhost:5173/yonetim/destek-dakikalari", {
        headers: { Cookie: supportCookie },
      }),
      params: {},
      context: {},
      unstable_pattern: "/yonetim/destek-dakikalari",
    } as never);
    expect(supSessionView.canManageMinutes).toBe(false);

    // Ek Gereksinimler: Ücretsiz giriş gerektirmeyen destek formu + WhatsApp numara kuralı
    const contactBeforeWa = await iletisimLoader();
    expect(contactBeforeWa.whatsappUrl).toBeNull(); // Sahte numara gösterilmez

    const publicRes = (await iletisimAction({
      request: makePostRequest("http://localhost:5173/iletisim", {
        fullName: "Misafir Ziyaretçi",
        email: "ziyaretci@example.com",
        subject: "Alan adı ve kurulum hakkında ön bilgi",
        category: "general_inquiry",
        message: "Üyelik açmadan kurulum kapsamı hakkında bilgi almak istiyorum.",
      }),
      params: {},
      context: {},
      unstable_pattern: "/iletisim",
    } as never)) as { okInquiry?: { inquiryCode: string; trackingToken: string } };
    expect(publicRes.okInquiry?.inquiryCode).toMatch(/^INQ-\d{4}-\d{6}$/);

    // Misafir talebi ayrı `public_inquiries` tablosundadır, support_tickets veya entitlement açmaz
    expect(await db.select().from(publicInquiries)).toHaveLength(1);
    expect(await db.select().from(supportEntitlements)).toHaveLength(0);

    // Personel misafir talebini yanıtlar ve gizli dahili not ekler -> takip ekranı sadece açık yanıtı gösterir
    const [inqRow] = await db.select().from(publicInquiries);
    await managePublicInquiryByStaff(db, adapter, {
      inquiryId: inqRow!.id,
      status: "resolved",
      staffReply: "Merhaba, alan adınız kendi hesabınızda kalacak şekilde kurulum desteği veriyoruz.",
      internalNote: "GİZLİ NOT: Ziyaretçiye dönüş yapıldı.",
      actorUserId: supUser!.id,
      actorRole: "support",
    });

    const guestCheck = await getPublicInquiryByCodeAndToken(db, {
      inquiryCode: publicRes.okInquiry!.inquiryCode,
      trackingToken: publicRes.okInquiry!.trackingToken,
    });
    expect(guestCheck?.staffReply).toContain("kendi hesabınızda");
    expect(JSON.stringify(guestCheck)).not.toContain("GİZLİ NOT");

    const trackedPage = await destekTakipLoader({
      request: new Request(
        `http://localhost:5173/destek-takip?kod=${encodeURIComponent(publicRes.okInquiry!.inquiryCode)}&token=yanlis-token`,
      ),
      params: {},
      context: {},
      unstable_pattern: "/destek-takip",
    } as never);
    expect(trackedPage.inquiry).toBeNull();

    // WhatsApp numarası ayarlandığında resmî wa.me linki döner + manuel eşleştirme kaydı
    await updateSystemSettings(
      db,
      { whatsappBusinessNumber: "+90 555 000 11 22" },
      { userId: adminSeed.userId, role: "admin" },
    );
    const contactWithWa = await iletisimLoader();
    expect(contactWithWa.whatsappUrl).toMatch(/^https:\/\/wa\.me\/905550001122/);

    const waMatch = await matchWhatsappConversationByStaff(db, adapter, {
      customerId: custA!.customers.id,
      whatsappContactRef: "WA-TEST-01",
      operatorNotes: "WhatsApp üzerinden DNS görseli alındı.",
      category: "setup_dns_email",
      subject: "WhatsApp DNS desteği",
      description: "Müşteri Cloudflare NS ayarını sordu.",
      actorUserId: supUser!.id,
      actorRole: "support",
    });
    expect(waMatch.ticketCode).toMatch(/^T-\d{4}-\d{6}$/);
  });

  it("6-9. Randevu takvimi: çalışma saatleri, geçmiş/kapalı slot engeli, atomik çift rezervasyon engeli ve müşteri izolasyonu", async () => {
    const { adapter, db } = getLocalDatabase();
    const adminSeed = await ensureInitialAdminAccount({
      adapter,
      email: "admin-cal@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "POK",
      lastName: "Admin",
    });
    const adminLoginRes = (await girisAction({
      request: makePostRequest("http://localhost:5173/giris", {
        intent: "login",
        email: "admin-cal@pok.com.tr",
        password: "AdminSifre2026!",
      }),
      params: {},
      context: {},
      unstable_pattern: "/giris",
    } as never)) as Response;
    const adminCookie = extractCookieHeader(adminLoginRes);

    await registerVerifyAndLogin("r-cust1@example.com");
    await registerVerifyAndLogin("r-cust2@example.com");

    const [cust1] = await db
      .select()
      .from(customers)
      .innerJoin(users, eq(customers.userId, users.id))
      .where(eq(users.email, "r-cust1@example.com"));
    const [cust2] = await db
      .select()
      .from(customers)
      .innerJoin(users, eq(customers.userId, users.id))
      .where(eq(users.email, "r-cust2@example.com"));

    // Varsayılan kurallar: Çar(3)/Per(4)/Cum(5) 21:00-22:00 açık, diğerleri kararsız/kapalı;
    // başlangıçta randevu süresi kararlaştırılmadığı için rezervasyon kapalıdır!
    const rules = await listAvailabilityRules(db);
    expect(rules.find((r) => r.dayOfWeek === 3)?.isOpen).toBe(true);
    expect(rules.find((r) => r.dayOfWeek === 3)?.startTimeTr).toBe("21:00");
    expect(rules.find((r) => r.dayOfWeek === 1)?.isOpen).toBe(false);

    const disabledSlots = await getAvailableBookingSlots(db);
    expect(disabledSlots.enabled).toBe(false);

    // Yönetici sistem ayarından 30 dakika slot süresini belirler
    await updateSystemSettings(
      db,
      { appointmentDurationMin: 30 },
      { userId: adminSeed.userId, role: "admin" },
    );

    const openSlots = await getAvailableBookingSlots(db, { daysAhead: 14 });
    expect(openSlots.enabled).toBe(true);
    expect(openSlots.slots.length).toBeGreaterThan(0);
    const targetSlot = openSlots.slots[0]!;

    // 7. Geçmiş slot ve kapalı Pazartesi engellenir
    await expect(
      bookAppointmentForCustomer(db, adapter, {
        customerId: cust1!.customers.id,
        userId: cust1!.users.id,
        startUtcMs: Date.now() - 3600_000,
        anydeskConsent: true,
      }),
    ).rejects.toThrow();

    // Kapalı Pazartesi 21:00
    await expect(
      bookAppointmentForCustomer(db, adapter, {
        customerId: cust1!.customers.id,
        userId: cust1!.users.id,
        startUtcMs: istanbulLocalToUtcMs("2030-01-07", "21:00"), // Pazartesi
        anydeskConsent: true,
      }),
    ).rejects.toThrow(/açık değildir/i);

    // 8. Yönetici çalışma saatlerini değiştirip Pazartesi gününü açabilir
    await yonetimCalismaAction({
      request: makePostRequest(
        "http://localhost:5173/yonetim/calisma-saatleri",
        {
          intent: "update-rule",
          dayOfWeek: "1",
          isOpen: "on",
          startTimeTr: "19:00",
          endTimeTr: "20:00",
        },
        adminCookie,
      ),
      params: {},
      context: {},
      unstable_pattern: "/yonetim/calisma-saatleri",
    } as never);
    const updatedRules = await listAvailabilityRules(db);
    expect(updatedRules.find((r) => r.dayOfWeek === 1)?.isOpen).toBe(true);

    // Yönetici bir slotu kapatırsa rezervasyon reddedilir
    const secondSlot = openSlots.slots[1]!;
    await createBlockedSlot(db, {
      startUtcMs: secondSlot.startUtcMs,
      endUtcMs: secondSlot.endUtcMs,
      reason: "Bakım kapatması",
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });
    await expect(
      bookAppointmentForCustomer(db, adapter, {
        customerId: cust1!.customers.id,
        userId: cust1!.users.id,
        startUtcMs: secondSlot.startUtcMs,
        anydeskConsent: true,
      }),
    ).rejects.toThrow(/kapatılmıştır/i);

    // 6. İki eşzamanlı randevu isteği aynı slotu birlikte ALAMAZ
    const [res1, res2] = await Promise.allSettled([
      bookAppointmentForCustomer(db, adapter, {
        customerId: cust1!.customers.id,
        userId: cust1!.users.id,
        startUtcMs: targetSlot.startUtcMs,
        anydeskConsent: true,
      }),
      bookAppointmentForCustomer(db, adapter, {
        customerId: cust2!.customers.id,
        userId: cust2!.users.id,
        startUtcMs: targetSlot.startUtcMs,
        anydeskConsent: true,
      }),
    ]);

    const fulfilledCount = [res1, res2].filter((r) => r.status === "fulfilled").length;
    const rejectedCount = [res1, res2].filter((r) => r.status === "rejected").length;
    expect(fulfilledCount).toBe(1);
    expect(rejectedCount).toBe(1);

    // 9. Müşteri yalnızca kendi randevusunu görür ve iptal edebilir (başkasının randevusunu iptal edemez)
    const cust1Apps = await listCustomerAppointments(db, cust1!.customers.id);
    const cust2Apps = await listCustomerAppointments(db, cust2!.customers.id);
    expect(cust1Apps.length + cust2Apps.length).toBe(1);

    const winnerApp = cust1Apps[0] ?? cust2Apps[0]!;
    const loserCust = cust1Apps.length === 0 ? cust1! : cust2!;
    await expect(
      cancelAppointmentByCustomer(db, {
        appointmentId: winnerApp.id,
        customerId: loserCust.customers.id,
        userId: loserCust.users.id,
      }),
    ).rejects.toThrow(/yetkiniz yok/i);

    // Çalışma saati geri kapatma testi: updateAvailabilityRule doğrudan çalıştırılabilir
    await updateAvailabilityRule(db, {
      dayOfWeek: 1,
      isOpen: false,
      startTimeTr: null,
      endTimeTr: null,
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });
  });

  it("10-14. 120 dakika destek hakkı, idempotent oturum düşümü, negatif bakiye engeli, audit log ve Shopier sahte dönüş engeli", async () => {
    const { adapter, db } = getLocalDatabase();
    const adminSeed = await ensureInitialAdminAccount({
      adapter,
      email: "admin-min@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "POK",
      lastName: "Admin",
    });

    const custCookie = await registerVerifyAndLogin("dakika-musteri@example.com");
    const [custRow] = await db
      .select()
      .from(customers)
      .innerJoin(users, eq(customers.userId, users.id))
      .where(eq(users.email, "dakika-musteri@example.com"));

    // 14. Shopier ödeme dönüş parametresi (?status=success&paid=true) tek başına destek hakkı OLUŞTURAMAZ
    const [supCat] = await db.select().from(supportTickets);
    void supCat;
    const { serviceCategories } = await import("~/server/db/schema");
    const [monthlyCat] = await db
      .select()
      .from(serviceCategories)
      .where(eq(serviceCategories.slug, "support_monthly"));

    const pkgId = await createServiceProduct(
      db,
      {
        categoryId: monthlyCat!.id,
        slug: "aylik-120-s6",
        name: "Aylık 120 Dk Destek",
        description: "Test paketi",
        priceKurus: 200000,
        currency: "TRY",
        vatDisplayMode: "included",
        revisionLimit: null,
        pageLimit: null,
        supportMinutes: 120,
        extraMinutesAmount: null,
        shopierProductRef: "SHP-999001",
        shopierCheckoutUrl: "https://www.shopier.com/999001",
        isActive: true,
        includedFeatures: ["120 dk"],
        excludedFeatures: [],
      },
      { userId: adminSeed.userId, role: "admin" },
    );

    const unpaidOrder = await createPokOrderForCustomer(db, adapter, {
      customerId: custRow!.customers.id,
      customerCode: custRow!.customers.customerCode,
      customerEmail: "dakika-musteri@example.com",
      productId: pkgId,
    });

    await panelOrderDetailLoader({
      request: new Request(
        `http://localhost:5173/panel/siparisler/${unpaidOrder.orderId}?status=success&paid=true`,
        { headers: { Cookie: custCookie } },
      ),
      params: { orderId: unpaidOrder.orderId },
      context: {},
      unstable_pattern: "/panel/siparisler/:orderId",
    } as never);

    expect(await db.select().from(supportEntitlements)).toHaveLength(0);

    // 10. Yönetici gerekçe ve audit log ile 120 dakika hak tanımlar
    await grantSupportEntitlementByAdmin(db, {
      customerId: custRow!.customers.id,
      totalMinutes: 120,
      validDays: 30,
      reason: "Müşteri açılışı için yönetici onaylı 120 dk destek dönemi",
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });

    const panelBalance = await panelDestekSuresiLoader({
      request: new Request("http://localhost:5173/panel/destek-suresi", {
        headers: { Cookie: custCookie },
      }),
      params: {},
      context: {},
      unstable_pattern: "/panel/destek-suresi",
    } as never);
    expect(panelBalance.balance.totalMinutes).toBe(120);
    expect(panelBalance.balance.remainingMinutes).toBe(120);
    expect(panelBalance.settings.minuteRolloverPolicy).toBe("undecided");

    // Destek talebi ve teknik destek oturumu aç -> 25 dakika düş -> ikinci kez düşmeyi engelle!
    const createTkRes = (await panelDestekYeniAction({
      request: makePostRequest(
        "http://localhost:5173/panel/destek/yeni",
        {
          category: "technical_support",
          priority: "normal",
          subject: "AnyDesk bağlantı talebi",
          description: "Yazıcı sürücü ve ağ ayarı kontrol edilecek.",
        },
        custCookie,
      ),
      params: {},
      context: {},
      unstable_pattern: "/panel/destek/yeni",
    } as never)) as Response;
    const ticketId = createTkRes.headers.get("Location")!.split("/").pop()!;

    const sessionId = await startSupportSessionByStaff(db, {
      ticketId,
      channel: "anydesk",
      problemSummary: "AnyDesk teknik müdahale",
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });

    // 11. Aynı oturum iki kez tamamlansa / ücretlendirilse bile dakika yalnızca 1 kez (25 dk) düşülür
    const settle1 = await completeSupportSessionByStaff(db, adapter, {
      sessionId,
      resolutionSummary: "Sürücü kuruldu",
      billMinutes: true,
      explicitMinutes: 25,
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });
    expect(settle1.billedMinutes).toBe(25);
    expect(settle1.duplicate).toBe(false);

    const settle2 = await completeSupportSessionByStaff(db, adapter, {
      sessionId,
      resolutionSummary: "Tekrar tamamlama denemesi",
      billMinutes: true,
      explicitMinutes: 25,
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });
    expect(settle2.duplicate).toBe(true);

    const balAfterSession = await getCustomerSupportBalance(db, custRow!.customers.id);
    expect(balAfterSession.usedMinutes).toBe(25);
    expect(balAfterSession.remainingMinutes).toBe(95);

    // 12. Kalan 95 dk iken 200 dk düşme denemesi negatif bakiye oluşturamaz -> hata!
    await expect(
      adjustSupportMinutesByAdmin(db, adapter, {
        customerId: custRow!.customers.id,
        deltaMinutes: -200,
        reason: "Bakiye üstü geçersiz düşüm testi",
        actorUserId: adminSeed.userId,
        actorRole: "admin",
      }),
    ).rejects.toThrow(/negatif olamaz/i);

    const balAfterFail = await getCustomerSupportBalance(db, custRow!.customers.id);
    expect(balAfterFail.remainingMinutes).toBe(95);

    // 13. Geçerli yönetici dakika düzeltmesi (-15 dk) çalışır ve audit loga yazılır
    await adjustSupportMinutesByAdmin(db, adapter, {
      customerId: custRow!.customers.id,
      deltaMinutes: -15,
      reason: "Ek teknik çalışma mutabakat düşümü",
      actorUserId: adminSeed.userId,
      actorRole: "admin",
    });
    const balFinal = await getCustomerSupportBalance(db, custRow!.customers.id);
    expect(balFinal.remainingMinutes).toBe(80);

    const logs = await db.select().from(auditLogs);
    const actions = logs.map((l) => l.action);
    expect(actions).toContain("ADMIN_SUPPORT_ENTITLEMENT_GRANTED");
    expect(actions).toContain("ADMIN_SUPPORT_MINUTES_ADJUSTED");
    expect(actions).toContain("SUPPORT_SESSION_COMPLETED");
  });

  it("15. Aşama 1–5 verileri Aşama 6 (0003) migrationıyla bozulmadan korunur", async () => {
    const preStage6Dir = join(tempDir, "pre-stage6-migrations");
    mkdirSync(join(preStage6Dir, "meta"), { recursive: true });
    for (const f of [
      "0000_normal_strong_guy.sql",
      "0001_cooing_ben_parker.sql",
      "0002_cool_jane_foster.sql",
    ]) {
      copyFileSync(resolve(process.cwd(), "drizzle", f), join(preStage6Dir, f));
    }
    for (const s of ["0000_snapshot.json", "0001_snapshot.json", "0002_snapshot.json"]) {
      copyFileSync(resolve(process.cwd(), "drizzle/meta", s), join(preStage6Dir, "meta", s));
    }
    const fullJournal = JSON.parse(
      readFileSync(resolve(process.cwd(), "drizzle/meta/_journal.json"), "utf8"),
    ) as { version: string; dialect: string; entries: Array<{ idx: number }> };
    writeFileSync(
      join(preStage6Dir, "meta/_journal.json"),
      JSON.stringify({ ...fullJournal, entries: fullJournal.entries.slice(0, 3) }),
    );

    const upDbFile = join(tempDir, "stage5-to-stage6.sqlite");
    const raw = new Database(upDbFile);
    migrateBetterSqlite(drizzleBetterSqlite(raw), { migrationsFolder: preStage6Dir });

    const nowSec = Math.floor(Date.now() / 1000);
    raw
      .prepare(
        `INSERT INTO users (id, name, first_name, last_name, email, email_verified, role, account_status, created_at, updated_at)
         VALUES ('u-s5', 'Deniz Ak', 'Deniz', 'Ak', 'deniz@example.com', 1, 'customer', 'active', ?, ?)`,
      )
      .run(nowSec, nowSec);
    raw
      .prepare(
        `INSERT INTO customers (id, user_id, customer_code, created_at, updated_at) VALUES ('c-s5', 'u-s5', 'M-100001', ?, ?)`,
      )
      .run(nowSec, nowSec);
    raw
      .prepare(
        `INSERT INTO orders (id, order_code, customer_id, customer_code, customer_email_snapshot, status, total_amount_kurus, currency, created_at, updated_at)
         VALUES ('o-s5', 'ORD-2026-000001', 'c-s5', 'M-100001', 'deniz@example.com', 'pending_payment', 350000, 'TRY', ?, ?)`,
      )
      .run(nowSec, nowSec);
    raw
      .prepare(
        `INSERT INTO support_tickets (id, ticket_code, customer_id, source, category, subject, description, priority, status, created_at, updated_at)
         VALUES ('t-s5', 'T-2026-000001', 'c-s5', 'panel', 'technical_support', 'Önceki aşama talebi', 'Açıklama', 'normal', 'new', ?, ?)`,
      )
      .run(nowSec, nowSec);
    raw.close();

    // Şimdi Stage 6 bundle aç (0003 migration uygulanır)
    const upgraded = createDatabaseBundle(upDbFile);
    const [keptUser] = await upgraded.db.select().from(users).where(eq(users.id, "u-s5"));
    const [keptOrder] = await upgraded.db.select().from(orders).where(eq(orders.id, "o-s5"));
    const [keptTicket] = await upgraded.db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.id, "t-s5"));
    const seededRules = await listAvailabilityRules(upgraded.db);
    const openApps = await upgraded.db.select().from(appointments);

    expect(keptUser?.email).toBe("deniz@example.com");
    expect(keptOrder?.orderCode).toBe("ORD-2026-000001");
    expect(keptTicket?.ticketCode).toBe("T-2026-000001");
    expect(seededRules).toHaveLength(7);
    expect(openApps).toHaveLength(0);
    upgraded.adapter.close();
  });
});
