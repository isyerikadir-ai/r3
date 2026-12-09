// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { eq } from "drizzle-orm";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { getPlatformProxy, type PlatformProxy } from "wrangler";
import { action as authAction, loader as authLoader } from "~/routes/api.auth.$";
import { action as fileIdAction, loader as fileIdLoader } from "~/routes/api.files.$fileId";
import { action as fileUploadAction } from "~/routes/api.files.upload";
import { action as shopierWebhookAction } from "~/routes/api.webhooks.shopier";
import { createAuthInstance } from "~/server/auth/auth";
import { ensureInitialAdminAccount } from "~/server/auth/adminSeed";
import { D1DatabaseAdapter } from "~/server/db/adapters/d1";
import { customers, privateFiles, supportEntitlements, users } from "~/server/db/schema";
import { uploadPrivateFile } from "~/server/repositories/fileRepository";
import { createCustomerTicket } from "~/server/repositories/supportRepository";
import { runWithRequestRuntime, type RequestRuntime } from "~/server/runtime/requestContext";
import { istanbulLocalToUtcMs } from "~/server/repositories/appointmentRepository";
import { CloudflareEmailProvider } from "~/server/services/email";
import { R2PrivateStorageAdapter } from "~/server/services/privateFiles";
import { getClientIp } from "~/server/services/security";
import { InMemoryRateLimiter, PersistentAdapterRateLimiter } from "~/server/services/securityPorts";
import { CloudflareTurnstileVerifier } from "~/server/services/turnstile";
import { action as iletisimAction } from "~/routes/iletisim";
import type { WorkerEnv } from "../workers/app";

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
    for (const sqlStmt of chunks) {
      await d1.prepare(sqlStmt).run();
    }
  }
}

function buildTestRuntime(
  d1: D1Database,
  r2: R2Bucket,
  overrides?: Partial<RequestRuntime>,
): RequestRuntime {
  const adapter = new D1DatabaseAdapter(d1, "cloudflare-d1-test");
  return {
    adapter,
    emailProvider:
      overrides?.emailProvider ??
      new CloudflareEmailProvider({
        binding: null,
        fromAddress: "",
        mode: "cloudflare-free-restricted",
      }),
    storage: overrides?.storage ?? new R2PrivateStorageAdapter(r2),
    turnstile:
      overrides?.turnstile ??
      new CloudflareTurnstileVerifier({
        secretKey: null,
        stage: "test",
        enforceWhenUnconfigured: false,
        allowLocalBypass: true,
        adapter,
      }),
    rateLimiter: overrides?.rateLimiter ?? new PersistentAdapterRateLimiter(adapter),
    secrets: overrides?.secrets ?? {
      BETTER_AUTH_SECRET: "pok-stage7-test-secret-minimum-32-bytes!!",
      BETTER_AUTH_URL: "https://pok-com-tr-staging.workers.dev",
      R2_MAX_UPLOAD_BYTES: String(2 * 1024 * 1024),
    },
    waitUntil: overrides?.waitUntil,
  };
}

describe("POK Aşama 7 — Cloudflare Workers, D1, R2, Email Sending ve Turnstile Doğrulaması", () => {
  let proxy: PlatformProxy<WorkerEnv>;
  let d1: D1Database;
  let r2: R2Bucket;

  beforeAll(async () => {
    proxy = await getPlatformProxy<WorkerEnv>({
      configPath: "wrangler.jsonc",
      persist: false,
    });
    d1 = proxy.env.DB;
    r2 = proxy.env.FILES;
    await applyDrizzleMigrationsToD1(d1);
    const bootAdapter = new D1DatabaseAdapter(d1);
    await bootAdapter.ensureBaseSeeded();
  }, 30_000);

  afterAll(async () => {
    await proxy?.dispose();
  });

  it("1-3. D1 migration 0000-0005 tüm 40 tabloyu kurar, foreign key ve unique constraint uygular", async () => {
    const tablesRes = await d1
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'd1_%' AND name NOT LIKE '_cf_%'
         ORDER BY name`,
      )
      .all<{ name: string }>();

    const names = (tablesRes.results ?? []).map((r) => r.name);
    expect(names.length).toBe(40);
    expect(names).toContain("private_files");
    expect(names).toContain("rate_limit_buckets");
    expect(names).toContain("turnstile_used_tokens");
    expect(names).toContain("appointment_slot_locks");
    expect(names).toContain("public_inquiries");
    expect(names).toContain("orders");
    expect(names).toContain("shopier_webhook_events");

    const fkCheck = await d1.prepare(`PRAGMA foreign_key_check`).all();
    expect(fkCheck.results ?? []).toHaveLength(0);

    // Foreign key ihlali reddedilir
    await expect(
      d1
        .prepare(
          `INSERT INTO customers (id, user_id, customer_code, created_at, updated_at)
           VALUES ('bad-cust', 'non-existent-user', 'M-999999', 1000, 1000)`,
        )
        .run(),
    ).rejects.toThrow();

    // Unique constraint ihlali reddedilir
    await expect(
      d1
        .prepare(
          `INSERT INTO roles (id, code, name, permissions_json, created_at)
           VALUES ('dup-role', 'customer', 'Dup', '[]', 1000)`,
        )
        .run(),
    ).rejects.toThrow();
  });

  it("4-6. D1 müşteri ve sipariş numaraları eşzamanlı çakışmaz; destek dakikası atomik & negatif olmaz", async () => {
    const adapter = new D1DatabaseAdapter(d1);
    const { db } = adapter;

    // 4. 5 kullanıcı aynı anda müşteri numarası üretir -> benzersiz artan kodlar
    const now = Date.now();
    const userIds: string[] = [];
    for (let i = 0; i < 5; i++) {
      const uid = `d1-u-${crypto.randomUUID()}`;
      userIds.push(uid);
      await db.insert(users).values({
        id: uid,
        name: `Test ${i}`,
        firstName: "Test",
        lastName: `Kul${i}`,
        email: `d1-concurrent-${i}-${now}@example.com`,
        emailVerified: true,
        role: "customer",
        accountStatus: "pending_email",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    const codes = await Promise.all(userIds.map((uid) => adapter.assignCustomerCode(uid)));
    expect(new Set(codes).size).toBe(5);
    expect(codes.every((c) => /^M-\d+$/.test(c))).toBe(true);

    // Aynı userId tekrar çağrılırsa idempotent aynı numarayı döner
    const repeatCode = await adapter.assignCustomerCode(userIds[0]!);
    expect(repeatCode).toBe(codes[0]);

    // 5. Eşzamanlı sipariş numaraları benzersiz olur
    const orderCodes = await Promise.all([
      adapter.assignNextOrderCode(),
      adapter.assignNextOrderCode(),
      adapter.assignNextOrderCode(),
    ]);
    expect(new Set(orderCodes).size).toBe(3);

    // 6. D1 destek dakikası atomik düşüm + idempotency + negatif bakiye koruması
    const [custRow] = await db
      .select()
      .from(customers)
      .where(eq(customers.userId, userIds[0]!))
      .limit(1);

    const entId = crypto.randomUUID();
    await db.insert(supportEntitlements).values({
      id: entId,
      customerId: custRow!.id,
      totalMinutes: 120,
      usedMinutes: 0,
      validFromUtc: new Date(Date.now() - 1000),
      validUntilUtc: new Date(Date.now() + 86_400_000),
      grantedReason: "Aşama 7 D1 atomik test",
      status: "active",
    });

    const firstDeduct = await adapter.deductSupportMinutesAtomic({
      customerId: custRow!.id,
      minutesToDeduct: 70,
      idempotencyKey: "d1-idem-1",
      reasonType: "session",
      note: "İlk D1 oturumu",
    });
    expect(firstDeduct).toEqual({ ok: true, deducted: 70, duplicate: false });

    // Aynı idempotencyKey iki kez düşmez
    const dupDeduct = await adapter.deductSupportMinutesAtomic({
      customerId: custRow!.id,
      minutesToDeduct: 70,
      idempotencyKey: "d1-idem-1",
      reasonType: "session",
      note: "Tekrar istek",
    });
    expect(dupDeduct).toEqual({ ok: true, deducted: 70, duplicate: true });

    // İki eşzamanlı 40 dk isteğinden yalnızca 1'i başarılı olmalı (kalan 50 dk -> toplam 90 olur, asla 150 olmaz!)
    const concurrent = await Promise.all([
      adapter.deductSupportMinutesAtomic({
        customerId: custRow!.id,
        minutesToDeduct: 40,
        idempotencyKey: "d1-race-a",
        reasonType: "session",
        note: "Race A",
      }),
      adapter.deductSupportMinutesAtomic({
        customerId: custRow!.id,
        minutesToDeduct: 40,
        idempotencyKey: "d1-race-b",
        reasonType: "session",
        note: "Race B",
      }),
    ]);

    const okCount = concurrent.filter((r) => r.ok).length;
    const failCount = concurrent.filter((r) => !r.ok).length;
    expect(okCount).toBe(1);
    expect(failCount).toBe(1);

    const [afterEnt] = await db
      .select()
      .from(supportEntitlements)
      .where(eq(supportEntitlements.id, entId));
    expect(afterEnt!.usedMinutes).toBe(110);
    expect(afterEnt!.totalMinutes - afterEnt!.usedMinutes).toBeGreaterThanOrEqual(0);
  });

  it("7-9. D1 randevu kilidi: eşzamanlı çakışma, 60 dk çift kilit, 21:15 off-grid reddi ve iptalde kilit temizliği", async () => {
    const adapter = new D1DatabaseAdapter(d1);
    const { db } = adapter;

    const uA = `d1-apt-a-${crypto.randomUUID()}`;
    const uB = `d1-apt-b-${crypto.randomUUID()}`;
    for (const [idx, uid] of [uA, uB].entries()) {
      await db.insert(users).values({
        id: uid,
        name: `Randevu Test ${idx}`,
        firstName: "Randevu",
        lastName: `Test${idx}`,
        email: `${uid}@example.com`,
        emailVerified: true,
        role: "customer",
        accountStatus: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
    await adapter.assignCustomerCode(uA);
    await adapter.assignCustomerCode(uB);

    const [custA] = await db.select().from(customers).where(eq(customers.userId, uA));
    const [custB] = await db.select().from(customers).where(eq(customers.userId, uB));

    // Çarşamba günü 2031-01-08 (Europe/Istanbul 21:00–22:00 açık!)
    const slot2100 = istanbulLocalToUtcMs("2031-01-08", "21:00");
    const slot2115 = istanbulLocalToUtcMs("2031-01-08", "21:15");
    const slot2130 = istanbulLocalToUtcMs("2031-01-08", "21:30");
    const closedMonday = istanbulLocalToUtcMs("2031-01-06", "21:00");
    const outOfHoursWed = istanbulLocalToUtcMs("2031-01-08", "18:00");

    // 1. Aynı anda gelen iki aynı 30 dk slot isteğinde yalnızca 1'i başarılı olur
    const [race1, race2] = await Promise.all([
      adapter.bookAppointmentAtomic({
        customerId: custA!.id,
        startUtcMs: slot2100,
        durationMin: 30,
        anydeskConsent: true,
      }),
      adapter.bookAppointmentAtomic({
        customerId: custB!.id,
        startUtcMs: slot2100,
        durationMin: 30,
        anydeskConsent: true,
      }),
    ]);

    expect([race1, race2].filter((r) => r.ok)).toHaveLength(1);
    expect([race1, race2].filter((r) => !r.ok)).toHaveLength(1);

    const winner = race1.ok ? race1 : (race2 as Extract<typeof race2, { ok: true }>);

    // 2. 21:00–21:30 doluyken 21:00–22:00 (60 dk) isteği reddedilir + ek appointment oluşmaz
    const overlap60 = await adapter.bookAppointmentAtomic({
      customerId: custB!.id,
      startUtcMs: slot2100,
      durationMin: 60,
      anydeskConsent: true,
    });
    expect(overlap60.ok).toBe(false);

    // 3. 21:00–21:30 rezervasyonu varken keyfî 21:15–21:45 isteği reddedilir (grid dışında!)
    const offGrid2115 = await adapter.bookAppointmentAtomic({
      customerId: custB!.id,
      startUtcMs: slot2115,
      durationMin: 30,
      anydeskConsent: true,
    });
    expect(offGrid2115.ok).toBe(false);

    // 4. Kapalı gün veya çalışma saati dışı reddedilir
    const closedRes = await adapter.bookAppointmentAtomic({
      customerId: custB!.id,
      startUtcMs: closedMonday,
      durationMin: 30,
      anydeskConsent: true,
    });
    expect(closedRes.ok).toBe(false);

    const offHoursRes = await adapter.bookAppointmentAtomic({
      customerId: custB!.id,
      startUtcMs: outOfHoursWed,
      durationMin: 30,
      anydeskConsent: true,
    });
    expect(offHoursRes.ok).toBe(false);

    // İptal işleminde hem appointment status güncellenir hem slot kilidi atomik silinir
    const cancelled = await adapter.cancelAppointmentAtomic({
      appointmentId: winner.appointmentId,
      nextStatus: "cancelled_by_customer",
      cancellationReason: "İptal kilit temizliği testi",
      cancelledByUserId: uA,
    });
    expect(cancelled.ok).toBe(true);

    // 5. Şimdi 60 dakikalık (21:00–22:00) randevu hem 21:00 hem 21:30 kilitlerini oluşturur;
    //    21:30–22:00 isteği ikinci yarım saat kilidi nedeniyle reddedilir!
    const full60 = await adapter.bookAppointmentAtomic({
      customerId: custA!.id,
      startUtcMs: slot2100,
      durationMin: 60,
      anydeskConsent: true,
    });
    expect(full60.ok).toBe(true);

    const locksFor60 = await d1
      .prepare(`SELECT slot_start_utc FROM appointment_slot_locks WHERE appointment_id = ?`)
      .bind((full60 as Extract<typeof full60, { ok: true }>).appointmentId)
      .all<{ slot_start_utc: number }>();
    expect(locksFor60.results).toHaveLength(2);

    const secondHalf30 = await adapter.bookAppointmentAtomic({
      customerId: custB!.id,
      startUtcMs: slot2130,
      durationMin: 30,
      anydeskConsent: true,
    });
    expect(secondHalf30.ok).toBe(false);
  });

  it("10-11 & CPU Ölçümü: Better Auth + D1 + CF-Connecting-IP rate limit + zamanlama ölçümü", async () => {
    const adapter = new D1DatabaseAdapter(d1);
    const outbox: Array<{ to: string; actionUrl: string }> = [];
    const runtime = buildTestRuntime(d1, r2, {
      emailProvider: {
        async send(mail) {
          outbox.push({ to: mail.to, actionUrl: mail.actionUrl });
          return { sent: true, provider: "cloudflare", messageId: `test-${Date.now()}` };
        },
      },
    });

    const auth = createAuthInstance({
      adapter,
      emailProvider: runtime.emailProvider,
      baseURL: "https://pok-com-tr-staging.workers.dev",
      secret: runtime.secrets.BETTER_AUTH_SECRET,
    });

    const email = `worker-auth-${Date.now()}@example.com`;
    const pass = "GucluParola2026!";

    // 1) Kayıt CPU/süre ölçümü
    const tSignUpStart = performance.now();
    await auth.api.signUpEmail({
      body: {
        name: "Worker Kullanıcısı",
        firstName: "Worker",
        lastName: "Kullanıcısı",
        email,
        password: pass,
        callbackURL: "/eposta-dogrula",
      },
    });
    const signUpMs = performance.now() - tSignUpStart;

    expect(outbox).toHaveLength(1);
    const verifyToken = new URL(outbox[0]!.actionUrl).searchParams.get("token")!;

    // 2) E-posta doğrulama ve M- müşteri numarası atama süresi
    const tVerifyStart = performance.now();
    const verifyRes = await runWithRequestRuntime(runtime, () =>
      authLoader({
        request: new Request(`https://pok-com-tr-staging.workers.dev/api/auth/verify-email?token=${encodeURIComponent(verifyToken)}`),
        params: { "*": "verify-email" },
        context: {} as never,
        unstable_pattern: "/api/auth/*",
      } as never),
    );
    const verifyMs = performance.now() - tVerifyStart;
    expect([200, 302]).toContain(verifyRes.status);

    // 3) Giriş CPU/süre ölçümü + CF-Connecting-IP kontrolü
    const tSignInStart = performance.now();
    const signInRes = await auth.api.signInEmail({
      body: { email, password: pass },
      asResponse: true,
    });
    const signInMs = performance.now() - tSignInStart;
    expect(signInRes.status).toBe(200);

    const cookie = signInRes.headers.get("set-cookie")?.split(";")[0] ?? "";
    const tSessionStart = performance.now();
    const sess = await auth.api.getSession({
      headers: new Headers({ cookie, "cf-connecting-ip": "198.51.100.10" }),
    });
    const sessionMs = performance.now() - tSessionStart;
    expect(sess?.user?.email).toBe(email);

    // 4) CF-Connecting-IP farklı istemci IP'leri için ayrı rate limit kovaları kullanır
    expect(
      getClientIp(
        new Request("https://pok-com-tr-staging.workers.dev/giris", {
          headers: { "cf-connecting-ip": "203.0.113.5", "x-forwarded-for": "10.0.0.1" },
        }),
      ),
    ).toBe("203.0.113.5");

    for (let i = 0; i < 10; i++) {
      await runtime.rateLimiter.consume(`inquiry:203.0.113.5`, 10, 60_000);
    }
    const blockedIp1 = await runtime.rateLimiter.consume(`inquiry:203.0.113.5`, 10, 60_000);
    const allowedIp2 = await runtime.rateLimiter.consume(`inquiry:198.51.100.99`, 10, 60_000);
    expect(blockedIp1.allowed).toBe(false);
    expect(allowedIp2.allowed).toBe(true);

    // Ölçümleri test çıktısında görünür kılar (Free Plan 10 ms CPU limiti kıyaslaması için gerçek ölçüm)
    console.info(
      `[POK STAGE 7 WORKERS/D1 BENCHMARK] signUp=${signUpMs.toFixed(1)}ms | verifyEmail=${verifyMs.toFixed(1)}ms | signIn=${signInMs.toFixed(1)}ms | getSession=${sessionMs.toFixed(1)}ms`,
    );
    expect(signUpMs).toBeGreaterThan(0);
    expect(signInMs).toBeGreaterThan(0);
  });

  it("12-13. Turnstile Siteverify: eksik, hatalı ve tekrar kullanılan tokenlar reddedilir", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), { status: 200 }),
      );

    const verifier = new CloudflareTurnstileVerifier({
      secretKey: "test-secret-only",
      fetchImpl: fetchMock,
    });

    // Boş token reddi
    const emptyRes = await verifier.verify("", "198.51.100.2");
    expect(emptyRes.success).toBe(false);

    // Başarısız siteverify reddi
    const badRes = await verifier.verify("bad-token-1", "198.51.100.2");
    expect(badRes.success).toBe(false);
    expect(badRes.reason).toContain("invalid-input-response");

    // Geçerli tek kullanımlık token onaylanır
    const okRes = await verifier.verify("valid-single-use-tok", "198.51.100.2");
    expect(okRes.success).toBe(true);

    // Aynı token ikinci kez sunucuda reddedilir (replay koruması)
    const replayRes = await verifier.verify("valid-single-use-tok", "198.51.100.2");
    expect(replayRes.success).toBe(false);
    expect(replayRes.reason).toContain("tekrar");

    // Form aksiyonuna bağlı Turnstile başarısızsa kayıt/talep oluşmaz
    const runtimeWithFailTurnstile = buildTestRuntime(d1, r2, {
      turnstile: verifier,
    });
    const contactAttempt = await runWithRequestRuntime(runtimeWithFailTurnstile, async () => {
      const form = new URLSearchParams({
        fullName: "Bot Şüphesi",
        email: "bot@example.com",
        subject: "Test",
        category: "general_inquiry",
        message: "Bu istek başarısız turnstile nedeniyle reddedilmelidir.",
        "cf-turnstile-response": "",
      });
      return iletisimAction({
        request: new Request("https://pok-com-tr-staging.workers.dev/iletisim", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: form.toString(),
        }),
        params: {},
        context: {} as never,
        unstable_pattern: "/iletisim",
      } as never);
    });
    expect((contactAttempt as { error?: string }).error).toContain("Bot doğrulaması başarısız");
  });

  it("14-16. R2 Private Bucket: yetkisiz erişim, çapraz müşteri IDOR ve zararlı dosya imzası reddedilir", async () => {
    const adapter = new D1DatabaseAdapter(d1);
    const { db } = adapter;
    const storage = new R2PrivateStorageAdapter(r2);

    const admin = await ensureInitialAdminAccount({
      adapter,
      email: "admin-r2@pok.com.tr",
      password: "AdminSifre2026!",
      firstName: "Admin",
      lastName: "R2",
    });

    const custUser1 = `r2-u1-${crypto.randomUUID()}`;
    const custUser2 = `r2-u2-${crypto.randomUUID()}`;
    for (const [idx, uid] of [custUser1, custUser2].entries()) {
      await db.insert(users).values({
        id: uid,
        name: `R2 Müşteri ${idx}`,
        firstName: "Müşteri",
        lastName: `${idx}`,
        email: `${uid}@example.com`,
        emailVerified: true,
        role: "customer",
        accountStatus: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await adapter.assignCustomerCode(uid);
    }

    const [c1] = await db.select().from(customers).where(eq(customers.userId, custUser1));
    const [c2] = await db.select().from(customers).where(eq(customers.userId, custUser2));

    const ticket = await createCustomerTicket(db, adapter, {
      customerId: c1!.id,
      customerCode: c1!.customerCode,
      userId: custUser1,
      category: "technical_support",
      subject: "R2 ek testi",
      description: "Müşteri 1 destek talebi için PNG ekran görüntüsü.",
    });

    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
    const uploaded = await uploadPrivateFile(db, storage, {
      fileName: "ekran-goruntusu.png",
      declaredMime: "image/png",
      bytes: validPng,
      scope: "ticket_attachment",
      ticketId: ticket.ticketId,
      actorUserId: custUser1,
      actorRole: "customer",
      actorCustomerId: c1!.id,
    });

    // R2 anahtarı tahmin edilemez UUID yapısındadır (dosya adı içermez)
    expect(uploaded.r2Key).toMatch(/^priv\/[0-9a-f-]{36}$/);

    // Sahte .png uzantılı HTML dosyası (magic-byte uyuşmazlığı) ve .html/.svg reddedilir
    await expect(
      uploadPrivateFile(db, storage, {
        fileName: "fake-image.png",
        declaredMime: "image/png",
        bytes: new TextEncoder().encode("<html><script>alert(1)</script></html>"),
        scope: "ticket_attachment",
        ticketId: ticket.ticketId,
        actorUserId: custUser1,
        actorRole: "customer",
        actorCustomerId: c1!.id,
      }),
    ).rejects.toThrow(/imza/i);

    await expect(
      uploadPrivateFile(db, storage, {
        fileName: "payload.html",
        declaredMime: "text/html",
        bytes: new TextEncoder().encode("<h1>xss</h1>"),
        scope: "ticket_attachment",
        ticketId: ticket.ticketId,
        actorUserId: custUser1,
        actorRole: "customer",
        actorCustomerId: c1!.id,
      }),
    ).rejects.toThrow(/Desteklenmeyen/i);

    // Boyut sınırı aşımı reddedilir
    await expect(
      uploadPrivateFile(db, storage, {
        fileName: "big.png",
        declaredMime: "image/png",
        bytes: validPng,
        scope: "ticket_attachment",
        ticketId: ticket.ticketId,
        actorUserId: custUser1,
        actorRole: "customer",
        actorCustomerId: c1!.id,
        maxBytes: 4,
      }),
    ).rejects.toThrow(/boyutu/i);

    // 14. Yetkisiz (oturumsuz) indirme 401 döner
    const runtime = buildTestRuntime(d1, r2);
    const anonDownload = await runWithRequestRuntime(runtime, () =>
      fileIdLoader({
        request: new Request(`https://pok-com-tr-staging.workers.dev/api/files/${uploaded.fileId}`),
        params: { fileId: uploaded.fileId },
        context: {} as never,
        unstable_pattern: "/api/files/:fileId",
      } as never),
    );
    expect(anonDownload.status).toBe(401);

    // 15. Müşteri 2, Müşteri 1'in R2 dosyasını indiremez (403 IDOR)
    const directRes = await import("~/server/repositories/fileRepository").then((m) =>
      m.downloadPrivateFileAuthorized(db, storage, {
        fileId: uploaded.fileId,
        actorUserId: custUser2,
        actorRole: "customer",
        actorCustomerId: c2!.id,
      }),
    );
    expect(directRes.ok).toBe(false);
    if (!directRes.ok) expect(directRes.status).toBe(403);

    // Sahibi veya Admin HTTP uç noktasından indirdiğinde güvenli başlıklar döner;
    // ayrıca oturumlu POST /api/files/upload -> GET /api/files/:id -> DELETE doğrulaması yapılır.
    const adminSignIn = await runWithRequestRuntime(runtime, () =>
      authAction({
        request: new Request("https://pok-com-tr-staging.workers.dev/api/auth/sign-in/email", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "https://pok-com-tr-staging.workers.dev",
          },
          body: JSON.stringify({ email: "admin-r2@pok.com.tr", password: "AdminSifre2026!" }),
        }),
        params: { "*": "sign-in/email" },
        context: {} as never,
        unstable_pattern: "/api/auth/*",
      } as never),
    );
    const adminCookie = adminSignIn.headers.get("set-cookie")?.split(";")[0] ?? "";
    expect(adminCookie).toBeTruthy();

    const formData = new FormData();
    formData.append("scope", "admin_internal");
    formData.append("file", new File([validPng], "test-rapor.png", { type: "image/png" }));
    const uploadRes = await runWithRequestRuntime(runtime, () =>
      fileUploadAction({
        request: new Request("https://pok-com-tr-staging.workers.dev/api/files/upload", {
          method: "POST",
          headers: {
            Origin: "https://pok-com-tr-staging.workers.dev",
            Cookie: adminCookie,
          },
          body: formData,
        }),
        params: {},
        context: {} as never,
        unstable_pattern: "/api/files/upload",
      } as never),
    );
    expect(uploadRes.status).toBe(201);
    const uploadedJson = (await uploadRes.json()) as { file: { fileId: string; r2Key: string } };

    const adminHttpDownload = await runWithRequestRuntime(runtime, () =>
      fileIdLoader({
        request: new Request(`https://pok-com-tr-staging.workers.dev/api/files/${uploadedJson.file.fileId}`, {
          headers: { Cookie: adminCookie },
        }),
        params: { fileId: uploadedJson.file.fileId },
        context: {} as never,
        unstable_pattern: "/api/files/:fileId",
      } as never),
    );
    expect(adminHttpDownload.status).toBe(200);
    expect(adminHttpDownload.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(adminHttpDownload.headers.get("Content-Disposition")).toContain("attachment;");

    const delRes = await runWithRequestRuntime(runtime, () =>
      fileIdAction({
        request: new Request(`https://pok-com-tr-staging.workers.dev/api/files/${uploadedJson.file.fileId}`, {
          method: "DELETE",
          headers: {
            Origin: "https://pok-com-tr-staging.workers.dev",
            Cookie: adminCookie,
          },
        }),
        params: { fileId: uploadedJson.file.fileId },
        context: {} as never,
        unstable_pattern: "/api/files/:fileId",
      } as never),
    );
    expect(delRes.status).toBe(200);

    const adminDownload = await import("~/server/repositories/fileRepository").then((m) =>
      m.downloadPrivateFileAuthorized(db, storage, {
        fileId: uploaded.fileId,
        actorUserId: admin.userId,
        actorRole: "admin",
      }),
    );
    expect(adminDownload.ok).toBe(true);
    if (adminDownload.ok) {
      expect(adminDownload.bytes).toEqual(validPng);
    }

    // D1 private_files metadata tablosunda ikili içerik değil metadata saklanır
    const [metaRow] = await db.select().from(privateFiles).where(eq(privateFiles.id, uploaded.fileId));
    expect(metaRow?.r2Key).toBe(uploaded.r2Key);
  });

  it("17-19. Cloudflare Email Sending Free plan kısıtları, hata yönetimi ve Shopier/RBAC regresyonu", async () => {
    const mockSend = vi.fn().mockResolvedValue({ messageId: "cf-msg-1" });
    const emailProvider = new CloudflareEmailProvider({
      binding: { send: mockSend } as unknown as SendEmail,
      fromAddress: "noreply@pok.com.tr",
      mode: "cloudflare-free-restricted",
      verifiedRecipients: ["admin@pok.com.tr"],
    });

    // Free planda doğrulanmamış müşteri adresine sessizce başarılı dönemez
    const unverifiedRes = await emailProvider.send({
      to: "random-customer@example.com",
      subject: "Doğrulama",
      templateKey: "email_verification",
      actionUrl: "https://pok.com.tr/eposta-dogrula?token=secret-tok",
      text: "Link",
      html: "<p>Link</p>",
    });
    expect(unverifiedRes.sent).toBe(false);
    expect(unverifiedRes.errorCode).toBe("E_CF_FREE_UNVERIFIED_RECIPIENT");
    expect(mockSend).not.toHaveBeenCalled();

    // Doğrulanmış yönetici adresi gönderilebilir
    const verifiedRes = await emailProvider.send({
      to: "admin@pok.com.tr",
      subject: "Test",
      templateKey: "email_verification",
      actionUrl: "https://pok.com.tr/eposta-dogrula?token=tok2",
      text: "Test",
      html: "<p>Test</p>",
    });
    expect(verifiedRes.sent).toBe(true);
    expect(mockSend).toHaveBeenCalledTimes(1);

    // Sağlayıcı fırlatırsa sent: false döner (hata yutulmaz)
    const failingProvider = new CloudflareEmailProvider({
      binding: {
        send: vi.fn().mockRejectedValue(new Error("SMTP relay unreachable")),
      } as unknown as SendEmail,
      fromAddress: "noreply@pok.com.tr",
      mode: "cloudflare-paid",
    });
    const failRes = await failingProvider.send({
      to: "musteri@example.com",
      subject: "Hata testi",
      templateKey: "password_reset",
      actionUrl: "https://pok.com.tr/sifre-sifirla?token=secret-reset",
      text: "Reset",
      html: "<p>Reset</p>",
    });
    expect(failRes.sent).toBe(false);
    expect(failRes.errorCode).toBe("E_CF_EMAIL_SEND_FAILED");

    // Shopier webhook imza eksikliği Worker runtime üzerinde güvenli şekilde reddedilir
    const runtime = buildTestRuntime(d1, r2);
    const webhookRes = await runWithRequestRuntime(runtime, () =>
      shopierWebhookAction({
        request: new Request("https://pok-com-tr-staging.workers.dev/api/webhooks/shopier", {
          method: "POST",
          body: JSON.stringify({ event: "order.created", id: "999" }),
        }),
        params: {},
        context: {} as never,
        unstable_pattern: "/api/webhooks/shopier",
      } as never),
    );
    expect(webhookRes.status).toBe(503);
  });

  it("20-21. Çoklu Worker isolate'ları arasında D1 rate limit kalıcılığı, akış ayrımı ve sınırlı bellek temizliği", async () => {
    // İki ayrı Worker isteği (ayrı D1DatabaseAdapter örnekleri) aynı D1 veritabanında aynı kovayı paylaşır
    const adapterIso1 = new D1DatabaseAdapter(d1, "worker-iso-1");
    const adapterIso2 = new D1DatabaseAdapter(d1, "worker-iso-2");
    const limiter1 = new PersistentAdapterRateLimiter(adapterIso1);
    const limiter2 = new PersistentAdapterRateLimiter(adapterIso2);

    const ip = "203.0.113.77";
    const r1 = await limiter1.consume(`login:${ip}`, 3, 60_000);
    const r2Consume = await limiter2.consume(`login:${ip}`, 3, 60_000);
    // Aynı IP farklı akış (register) için ayrı kova kullanır
    const regCheck = await limiter1.consume(`register:${ip}`, 3, 60_000);
    expect(r1.allowed).toBe(true);
    expect(r2Consume.allowed).toBe(true);
    expect(regCheck.allowed).toBe(true);

    // Aynı anda gelen eşzamanlı istekler atomik sayacı aşamaz
    const [concA, concB] = await Promise.all([
      limiter1.consume(`login:${ip}`, 3, 60_000),
      limiter2.consume(`login:${ip}`, 3, 60_000),
    ]);
    expect([concA.allowed, concB.allowed].filter(Boolean)).toHaveLength(1);

    // InMemoryRateLimiter eski/fazla kayıtları temizleyerek sınırsız büyümeyi önler
    const memLimiter = new InMemoryRateLimiter(3);
    await memLimiter.consume("k1", 5, 1);
    await memLimiter.consume("k2", 5, 60_000);
    await memLimiter.consume("k3", 5, 60_000);
    await memLimiter.consume("k4", 5, 60_000);
    expect(memLimiter.size()).toBeLessThanOrEqual(3);
  });

  it("22-23. Turnstile sertleştirme: hostname/action kontrolü, D1 eşzamanlı token kilidi (hash) ve staging fail-closed", async () => {
    const adapterIso1 = new D1DatabaseAdapter(d1, "turnstile-iso-1");
    const adapterIso2 = new D1DatabaseAdapter(d1, "turnstile-iso-2");

    // 1) Secret eksikken staging/production ortamı sessizce GEÇMEZ (fail-closed)
    const stagingNoSecret = new CloudflareTurnstileVerifier({
      secretKey: "",
      stage: "staging",
      enforceWhenUnconfigured: true,
      allowLocalBypass: false,
      adapter: adapterIso1,
    });
    const noSecretRes = await stagingNoSecret.verify("any-token", "198.51.100.10", {
      expectedAction: "public_inquiry",
      expectedHostnames: ["pok-com-tr-staging.workers.dev"],
    });
    expect(noSecretRes.success).toBe(false);
    expect(noSecretRes.reason).toContain("yapılandırılmadığı");

    // 2) Yanlış action veya yanlış hostname içeren Siteverify cevabı reddedilir
    const mismatchFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            action: "login",
            hostname: "pok-com-tr-staging.workers.dev",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            action: "public_inquiry",
            hostname: "evil.example.com",
          }),
          { status: 200 },
        ),
      );

    const strictVerifier = new CloudflareTurnstileVerifier({
      secretKey: "staging-secret-key",
      stage: "staging",
      enforceWhenUnconfigured: true,
      allowLocalBypass: false,
      allowedHostnames: ["pok-com-tr-staging.workers.dev"],
      adapter: adapterIso1,
      fetchImpl: mismatchFetch,
    });

    const wrongActionRes = await strictVerifier.verify("tok-wrong-action-1", "198.51.100.10", {
      expectedAction: "public_inquiry",
      expectedHostnames: ["pok-com-tr-staging.workers.dev"],
    });
    expect(wrongActionRes.success).toBe(false);
    expect(wrongActionRes.reason).toContain("aksiyon");

    const wrongHostRes = await strictVerifier.verify("tok-wrong-host-2", "198.51.100.10", {
      expectedAction: "public_inquiry",
      expectedHostnames: ["pok-com-tr-staging.workers.dev"],
    });
    expect(wrongHostRes.success).toBe(false);
    expect(wrongHostRes.reason).toContain("hostname");

    // 3) Aynı geçerli token iki ayrı Worker isteğinde eşzamanlı kullanılırsa yalnızca 1'i başarılı olur;
    //    D1 üzerinde ham token değil SHA-256 hash saklanır
    const sharedValidToken = "turnstile-concurrent-raw-token-999";
    const rt1 = buildTestRuntime(d1, r2, {
      turnstile: new CloudflareTurnstileVerifier({
        secretKey: "staging-secret-key",
        stage: "staging",
        enforceWhenUnconfigured: true,
        allowLocalBypass: false,
        allowedHostnames: ["pok-com-tr-staging.workers.dev"],
        adapter: adapterIso1,
        fetchImpl: vi.fn<typeof fetch>().mockImplementation(
          async () =>
            new Response(
              JSON.stringify({
                success: true,
                action: "public_inquiry",
                hostname: "pok-com-tr-staging.workers.dev",
              }),
              { status: 200 },
            ),
        ),
      }),
    });
    const rt2 = buildTestRuntime(d1, r2, {
      turnstile: new CloudflareTurnstileVerifier({
        secretKey: "staging-secret-key",
        stage: "staging",
        enforceWhenUnconfigured: true,
        allowLocalBypass: false,
        allowedHostnames: ["pok-com-tr-staging.workers.dev"],
        adapter: adapterIso2,
        fetchImpl: vi.fn<typeof fetch>().mockImplementation(
          async () =>
            new Response(
              JSON.stringify({
                success: true,
                action: "public_inquiry",
                hostname: "pok-com-tr-staging.workers.dev",
              }),
              { status: 200 },
            ),
        ),
      }),
    });

    const buildFormReq = (token: string) =>
      new Request("https://pok-com-tr-staging.workers.dev/iletisim", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "cf-connecting-ip": "198.51.100.42",
        },
        body: new URLSearchParams({
          fullName: "Eşzamanlı Turnstile",
          email: "turnstile.race@example.com",
          subject: "Aynı Token Testi",
          category: "general_inquiry",
          message: "Aynı Turnstile tokenının eşzamanlı iki istekte engellenmesi testi.",
          "cf-turnstile-response": token,
        }).toString(),
      });

    const [postA, postB] = await Promise.all([
      runWithRequestRuntime(rt1, () =>
        iletisimAction({
          request: buildFormReq(sharedValidToken),
          params: {},
          context: {} as never,
          unstable_pattern: "/iletisim",
        } as never),
      ),
      runWithRequestRuntime(rt2, () =>
        iletisimAction({
          request: buildFormReq(sharedValidToken),
          params: {},
          context: {} as never,
          unstable_pattern: "/iletisim",
        } as never),
      ),
    ]);

    const okPosts = [postA, postB].filter((p) => Boolean((p as { okInquiry?: unknown }).okInquiry));
    const rejectedPosts = [postA, postB].filter((p) =>
      String((p as { error?: string }).error || "").includes("Bot doğrulaması başarısız"),
    );
    expect(okPosts).toHaveLength(1);
    expect(rejectedPosts).toHaveLength(1);

    // Ham token DB'de kesinlikle saklanmaz; sadece SHA-256 hex (64 karakter) bulunur
    const storedTokens = await d1
      .prepare(`SELECT token_hash, action, hostname FROM turnstile_used_tokens`)
      .all<{ token_hash: string; action: string; hostname: string | null }>();
    const hashes = (storedTokens.results ?? []).map((r) => r.token_hash);
    expect(hashes.every((h) => /^[a-f0-9]{64}$/.test(h))).toBe(true);
    expect(JSON.stringify(storedTokens.results)).not.toContain(sharedValidToken);

    // Süresi geçmiş token kayıtları temizlenir
    await d1
      .prepare(
        `INSERT INTO turnstile_used_tokens (token_hash, action, hostname, expires_at_ms, created_at_ms)
         VALUES ('0000000000000000000000000000000000000000000000000000000000000000', 'test', 'localhost', ?, ?)`,
      )
      .bind(Date.now() - 10_000, Date.now() - 20_000)
      .run();
    const pruned = await adapterIso1.pruneExpiredTurnstileTokens();
    expect(pruned).toBeGreaterThanOrEqual(1);
  });
});
