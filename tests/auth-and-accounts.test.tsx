// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { resetAuthCacheForTests } from "~/server/auth/auth";
import { promoteUserToAdminServerOnly } from "~/server/auth/adminSeed";
import { getAuthenticatedContext, requireAdminContext } from "~/server/auth/session";
import {
  createDatabaseBundle,
  getLocalDatabase,
  resetLocalDatabaseForTests,
} from "~/server/db/client";
import { customers, sessions, users, verificationTokens } from "~/server/db/schema";
import {
  assignCustomerCodeAtomic,
  consumeEmailVerificationTokenHash,
} from "~/server/services/customerCode";
import { getLocalEmailProvider } from "~/server/services/email";
import { action as kayitAction } from "~/routes/kayit";
import { action as girisAction } from "~/routes/giris";
import { loader as verifyLoader } from "~/routes/eposta-dogrula";
import { action as forgotAction } from "~/routes/sifremi-unuttum";
import { action as resetAction } from "~/routes/sifre-sifirla";
import { action as panelAction } from "~/routes/panel.section";
import { loader as panelLayoutLoader } from "~/routes/panel.layout";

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

describe("POK Aşama 3 — Gerçek Üyelik, Doğrulama, Oturum ve Güvenlik Testleri (20 Senaryo)", () => {
  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "pok-auth-test-"));
    dbFile = join(tempDir, "test.sqlite");
    process.env.POK_DB_PATH = dbFile;
    process.env.BETTER_AUTH_URL = "http://localhost:5173";
    process.env.BETTER_AUTH_SECRET = "test-secret-key-minimum-32-characters-long";
    resetLocalDatabaseForTests();
    resetAuthCacheForTests();
    getLocalEmailProvider().clear();
    getLocalEmailProvider().setSimulateFailure(false);
  });

  afterEach(() => {
    resetLocalDatabaseForTests();
    resetAuthCacheForTests();
    rmSync(tempDir, { recursive: true, force: true });
  });

  async function registerAndVerifyUser(email: string, password = "GucluSifre123!") {
    const res = await kayitAction({
      request: makePostRequest("http://localhost:5173/kayit", {
        intent: "register",
        firstName: "Ali",
        lastName: "Yılmaz",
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
    if (!res.ok) {
      throw new Error("REGISTER_FAILED: " + JSON.stringify(res));
    }
    expect(res).toMatchObject({ ok: true, registeredEmail: email.toLowerCase() });
    const emails = getLocalEmailProvider().getSentEmails().filter((e) => e.to === email.toLowerCase());
    const verifyUrl = emails[emails.length - 1]!.actionUrl;
    const token = new URL(verifyUrl).searchParams.get("token")!;

    const verifyRes = await verifyLoader({
      request: new Request(`http://localhost:5173/eposta-dogrula?token=${encodeURIComponent(token)}`),
      params: {},
      context: {},
      unstable_pattern: "/eposta-dogrula",
    } as never);
    return { token, verifyRes };
  }

  it("1-6. Kayıt validasyonu: hatalı e-posta, eksik alan, şifre politikası, şifre tekrarı, başarılı kayıt ve mükerrer e-posta engeli", async () => {
    // 2. Hatalı e-posta
    const badEmail = await kayitAction({
      request: makePostRequest("http://localhost:5173/kayit", {
        intent: "register",
        firstName: "Ali",
        lastName: "Yılmaz",
        email: "gecersiz-eposta",
        password: "GucluSifre123!",
        passwordConfirm: "GucluSifre123!",
        kvkkAck: "on",
        termsAccepted: "on",
      }),
      params: {},
      context: {},
      unstable_pattern: "/kayit",
    } as never);
    expect(badEmail.fieldErrors?.email).toBeTruthy();

    // 3. Eksik alan (ad kısa / eksik)
    const missingField = await kayitAction({
      request: makePostRequest("http://localhost:5173/kayit", {
        intent: "register",
        firstName: "",
        lastName: "Yılmaz",
        email: "ali@example.com",
        password: "GucluSifre123!",
        passwordConfirm: "GucluSifre123!",
        kvkkAck: "on",
        termsAccepted: "on",
      }),
      params: {},
      context: {},
      unstable_pattern: "/kayit",
    } as never);
    expect(missingField.fieldErrors?.firstName).toBeTruthy();

    // 4. Şifre politikası (zayıf şifre)
    const weakPass = await kayitAction({
      request: makePostRequest("http://localhost:5173/kayit", {
        intent: "register",
        firstName: "Ali",
        lastName: "Yılmaz",
        email: "ali@example.com",
        password: "zayif",
        passwordConfirm: "zayif",
        kvkkAck: "on",
        termsAccepted: "on",
      }),
      params: {},
      context: {},
      unstable_pattern: "/kayit",
    } as never);
    expect(weakPass.fieldErrors?.password).toBeTruthy();

    // 5. Şifre tekrarı eşleşmeme
    const mismatch = await kayitAction({
      request: makePostRequest("http://localhost:5173/kayit", {
        intent: "register",
        firstName: "Ali",
        lastName: "Yılmaz",
        email: "ali@example.com",
        password: "GucluSifre123!",
        passwordConfirm: "BaskaSifre123!",
        kvkkAck: "on",
        termsAccepted: "on",
      }),
      params: {},
      context: {},
      unstable_pattern: "/kayit",
    } as never);
    expect(mismatch.fieldErrors?.passwordConfirm).toBeTruthy();

    // 1. Geçerli kayıt
    const ok = await kayitAction({
      request: makePostRequest("http://localhost:5173/kayit", {
        intent: "register",
        firstName: "Ali",
        lastName: "Yılmaz",
        email: "ali@example.com",
        password: "GucluSifre123!",
        passwordConfirm: "GucluSifre123!",
        kvkkAck: "on",
        termsAccepted: "on",
      }),
      params: {},
      context: {},
      unstable_pattern: "/kayit",
    } as never);
    expect(ok.ok).toBe(true);

    // 6. Aynı e-postayla ikinci kayıt engeli
    const dup = await kayitAction({
      request: makePostRequest("http://localhost:5173/kayit", {
        intent: "register",
        firstName: "Ali",
        lastName: "Yılmaz",
        email: "ali@example.com",
        password: "GucluSifre123!",
        passwordConfirm: "GucluSifre123!",
        kvkkAck: "on",
        termsAccepted: "on",
      }),
      params: {},
      context: {},
      unstable_pattern: "/kayit",
    } as never);
    expect(dup.fieldErrors?.email).toBeTruthy();
  });

  it("7-11. Doğrulama e-postası hazırlama, hash saklama, geçerli doğrulama, tekrar kullanım, süre dolumu ve doğrulanmamış giriş engeli", async () => {
    await kayitAction({
      request: makePostRequest("http://localhost:5173/kayit", {
        intent: "register",
        firstName: "Ayşe",
        lastName: "Kaya",
        email: "ayse@example.com",
        password: "GucluSifre123!",
        passwordConfirm: "GucluSifre123!",
        kvkkAck: "on",
        termsAccepted: "on",
      }),
      params: {},
      context: {},
      unstable_pattern: "/kayit",
    } as never);

    // 7. Doğrulama e-postası hazırlandı ve DB'de açık token tutulmadı
    const sent = getLocalEmailProvider().getSentEmails();
    expect(sent.length).toBeGreaterThanOrEqual(1);
    const verifyUrl = sent[0]!.actionUrl;
    const token = new URL(verifyUrl).searchParams.get("token")!;

    const { db, sqlite } = getLocalDatabase();
    const tokenRows = await db.select().from(verificationTokens);
    expect(tokenRows.length).toBeGreaterThanOrEqual(1);
    for (const row of tokenRows) {
      expect(row.identifier).not.toContain(token);
    }

    // 11. Doğrulanmamış hesabın giriş engeli
    const blockedLogin = await girisAction({
      request: makePostRequest("http://localhost:5173/giris", {
        intent: "login",
        email: "ayse@example.com",
        password: "GucluSifre123!",
      }),
      params: {},
      context: {},
      unstable_pattern: "/giris",
    } as never);
    expect((blockedLogin as { needsVerificationEmail?: string }).needsVerificationEmail).toBe(
      "ayse@example.com",
    );

    // 8. Geçerli doğrulama bağlantısı -> active + M-100001
    const verified = await verifyLoader({
      request: new Request(`http://localhost:5173/eposta-dogrula?token=${encodeURIComponent(token)}`),
      params: {},
      context: {},
      unstable_pattern: "/eposta-dogrula",
    } as never);
    expect(verified.status).toBe("verified");
    expect(verified.customerCode).toBe("M-100001");

    // 10. Kullanılmış token ikinci kez çalışmamalı
    const reused = await verifyLoader({
      request: new Request(`http://localhost:5173/eposta-dogrula?token=${encodeURIComponent(token)}`),
      params: {},
      context: {},
      unstable_pattern: "/eposta-dogrula",
    } as never);
    expect(reused.status).toBe("error");
    expect(reused.message).toContain("daha önce kullanılmış");

    // 9. Süresi dolmuş token reddi
    await db.insert(verificationTokens).values({
      id: "expired-test-id",
      identifier: "email-verify:0000000000000000000000000000000000000000000000000000000000000000",
      value: "user-x",
      expiresAt: new Date(Date.now() - 10_000),
      usedAt: null,
    });
    // Süresi geçmiş satır için doğrudan hash eşlemesi
    sqlite
      .prepare(`UPDATE verification_tokens SET expires_at = ? WHERE id = 'expired-test-id'`)
      .run(Date.now() - 5_000);
    const { sha256Hex } = await import("~/server/services/security");
    const expiredRaw = "expired-raw-token";
    sqlite
      .prepare(
        `INSERT INTO verification_tokens (id, identifier, value, expires_at, used_at) VALUES (?, ?, ?, ?, NULL)`,
      )
      .run("exp-2", `email-verify:${sha256Hex(expiredRaw)}`, "u1", Date.now() - 5_000);
    const expCheck = consumeEmailVerificationTokenHash(sqlite, expiredRaw);
    expect(expCheck.status).toBe("expired");
  });

  it("12-15. Doğrulanmış giriş, hatalı şifre, şifre sıfırlama ve oturum kapatma", async () => {
    await registerAndVerifyUser("mehmet@example.com", "GucluSifre123!");

    // 13. Hatalı şifre
    const wrongPass = await girisAction({
      request: makePostRequest("http://localhost:5173/giris", {
        intent: "login",
        email: "mehmet@example.com",
        password: "YanlisSifre999!",
      }),
      params: {},
      context: {},
      unstable_pattern: "/giris",
    } as never);
    expect((wrongPass as { formError?: string }).formError).toContain("hatalı");

    // 12. Doğrulanmış giriş
    const loginRes = (await girisAction({
      request: makePostRequest("http://localhost:5173/giris", {
        intent: "login",
        email: "mehmet@example.com",
        password: "GucluSifre123!",
        rememberMe: "on",
      }),
      params: {},
      context: {},
      unstable_pattern: "/giris",
    } as never)) as Response;
    expect(loginRes.status).toBe(302);
    const cookie = extractCookieHeader(loginRes);
    expect(cookie).toContain("pok.session_token");

    const authed = await getAuthenticatedContext(
      new Request("http://localhost:5173/panel", { headers: { Cookie: cookie } }),
    );
    expect(authed?.customer?.customerCode).toBe("M-100001");

    // 14. Şifre sıfırlama akışı
    const forgotRes = await forgotAction({
      request: makePostRequest("http://localhost:5173/sifremi-unuttum", {
        email: "mehmet@example.com",
      }),
      params: {},
      context: {},
      unstable_pattern: "/sifremi-unuttum",
    } as never);
    expect(forgotRes.submitted).toBe(true);

    const resetEmail = getLocalEmailProvider()
      .getSentEmails()
      .find((e) => e.templateKey === "password_reset");
    expect(resetEmail).toBeDefined();
    const resetToken = new URL(resetEmail!.actionUrl).searchParams.get("token")!;

    const resetDone = await resetAction({
      request: makePostRequest("http://localhost:5173/sifre-sifirla", {
        token: resetToken,
        newPassword: "YeniGucluSifre456!",
        confirmPassword: "YeniGucluSifre456!",
      }),
      params: {},
      context: {},
      unstable_pattern: "/sifre-sifirla",
    } as never);
    expect(resetDone.success).toBe(true);

    // Eski oturum sıfırlama sonrasında sonlanmış olmalı
    const oldSessionAfterReset = await getAuthenticatedContext(
      new Request("http://localhost:5173/panel", { headers: { Cookie: cookie } }),
    );
    expect(oldSessionAfterReset).toBeNull();

    // Yeni şifreyle giriş + 15. Oturum kapatma
    const loginNew = (await girisAction({
      request: makePostRequest("http://localhost:5173/giris", {
        intent: "login",
        email: "mehmet@example.com",
        password: "YeniGucluSifre456!",
      }),
      params: {},
      context: {},
      unstable_pattern: "/giris",
    } as never)) as Response;
    const newCookie = extractCookieHeader(loginNew);

    const signoutRes = (await panelAction({
      request: makePostRequest(
        "http://localhost:5173/panel/guvenlik",
        { intent: "signout" },
        newCookie,
      ),
      params: {},
      context: {},
      unstable_pattern: "/panel/guvenlik",
    } as never)) as Response;
    expect(signoutRes.status).toBe(302);

    const { db } = getLocalDatabase();
    const activeSessions = await db.select().from(sessions);
    expect(activeSessions).toHaveLength(0);
  });

  it("16-18 & 20. Müşteri numarası çakışma testi, IDOR koruması, yetkisiz admin engeli ve veritabanı kalıcılığı", async () => {
    const { db, sqlite } = getLocalDatabase();

    // 16. 10 kullanıcı için atomik müşteri no üretimi (çakışmasız sıralı)
    const generated: string[] = [];
    for (let i = 1; i <= 10; i++) {
      const uid = `u-seq-${i}`;
      await db.insert(users).values({
        id: uid,
        name: `User ${i}`,
        firstName: "User",
        lastName: `${i}`,
        email: `seq${i}@example.com`,
        emailVerified: true,
        role: "customer",
        accountStatus: "active",
      });
      generated.push(assignCustomerCodeAtomic(sqlite, uid));
    }
    expect(new Set(generated).size).toBe(10);
    expect(generated[0]).toBe("M-100001");
    expect(generated[9]).toBe("M-100010");
    // Aynı kullanıcı için tekrar çağrıldığında yeni numara üretmez
    expect(assignCustomerCodeAtomic(sqlite, "u-seq-1")).toBe("M-100001");

    // 17. Müşteriler arası veri erişim engeli (IDOR) + 18. Yetkisiz admin engeli
    await registerAndVerifyUser("musteriA@example.com");
    await registerAndVerifyUser("musteriB@example.com");

    const loginA = (await girisAction({
      request: makePostRequest("http://localhost:5173/giris", {
        intent: "login",
        email: "musteriA@example.com",
        password: "GucluSifre123!",
      }),
      params: {},
      context: {},
      unstable_pattern: "/giris",
    } as never)) as Response;
    const cookieA = extractCookieHeader(loginA);

    // Müşteri A kendi panel profilini güncellerken başka user_id gönderse bile yalnızca kendi hesabı güncellenir
    await panelAction({
      request: makePostRequest(
        "http://localhost:5173/panel/profil",
        {
          intent: "update-profile",
          firstName: "GuncelA",
          lastName: "SoyadA",
          userId: "baskasinin-id-si",
          role: "admin",
        },
        cookieA,
      ),
      params: {},
      context: {},
      unstable_pattern: "/panel/profil",
    } as never);

    const [userB] = await db.select().from(users).where(eq(users.email, "musterib@example.com"));
    const [userA] = await db.select().from(users).where(eq(users.email, "musteria@example.com"));
    expect(userA?.firstName).toBe("GuncelA");
    expect(userA?.role).toBe("customer"); // Rol yükseltme engelli
    expect(userB?.firstName).toBe("Ali"); // Müşteri B etkilenmez

    // 18. Müşteri A /yonetim erişiminde 403 almalı; oturumsuz /panel erişimi /giris'e yönlendirmeli
    await expect(
      panelLayoutLoader({
        request: new Request("http://localhost:5173/panel"),
        params: {},
        context: {},
        unstable_pattern: "/panel",
      } as never),
    ).rejects.toMatchObject({ status: 302 });

    await expect(
      requireAdminContext(
        new Request("http://localhost:5173/yonetim", { headers: { Cookie: cookieA } }),
      ),
    ).rejects.toMatchObject({ status: 403 });

    // Kontrollü sunucu tarafı admin yükseltmesi sonrasında erişim sağlanır
    await promoteUserToAdminServerOnly(db, userA!.id);
    const adminCtx = await requireAdminContext(
      new Request("http://localhost:5173/yonetim", { headers: { Cookie: cookieA } }),
    );
    expect(adminCtx.user.role).toBe("admin");

    // 20. Veritabanı kalıcılığı: bağlantı kapatılıp aynı dosyadan tekrar açıldığında tüm veriler korunur
    resetLocalDatabaseForTests();
    const reopened = createDatabaseBundle(dbFile);
    const persistedCustomers = await reopened.db.select().from(customers);
    expect(persistedCustomers.length).toBeGreaterThanOrEqual(12);
    reopened.sqlite.close();
  });

  it("19b. E-posta gönderimi başarısız olursa hesap aktif veya doğrulanmış olarak işaretlenmez", async () => {
    getLocalEmailProvider().setSimulateFailure(true);
    await kayitAction({
      request: makePostRequest("http://localhost:5173/kayit", {
        intent: "register",
        firstName: "Fail",
        lastName: "Mail",
        email: "failmail@example.com",
        password: "GucluSifre123!",
        passwordConfirm: "GucluSifre123!",
        kvkkAck: "on",
        termsAccepted: "on",
      }),
      params: {},
      context: {},
      unstable_pattern: "/kayit",
    } as never);

    const { db } = getLocalDatabase();
    const [u] = await db.select().from(users).where(eq(users.email, "failmail@example.com"));
    if (u) {
      expect(u.emailVerified).toBe(false);
      expect(u.accountStatus).toBe("pending_email");
    }
  });
});
