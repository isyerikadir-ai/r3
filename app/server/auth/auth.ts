import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import type { IDatabaseAdapter } from "~/server/db/ports";
import { getLocalDatabase } from "~/server/db/client";
import { accounts, sessions, users, verificationTokens } from "~/server/db/schema";
import { getNodeLocalEmailProvider } from "~/server/runtime/localFallback";
import { getActiveRequestRuntime, readServerSecret } from "~/server/runtime/requestContext";
import type { IEmailProvider } from "~/server/services/email";
import { escapeHtml, recordAuditLog } from "~/server/services/security";

export interface AuthConfigOptions {
  adapter: IDatabaseAdapter;
  emailProvider?: IEmailProvider;
  baseURL?: string;
  secret?: string;
  waitUntil?: (promise: Promise<unknown>) => void;
}

const DEFAULT_DEV_SECRET = "pok-local-dev-only-secret-change-in-production-32bytes";

/** Known development secret is only available outside staging/production runtimes. */
export function resolveAuthSecret(
  configuredSecret = readServerSecret("BETTER_AUTH_SECRET"),
  stage = readServerSecret("POK_STAGE"),
): string {
  const normalizedStage = (stage ?? "").trim().toLowerCase();
  if (normalizedStage === "staging" || normalizedStage === "production") {
    if (!configuredSecret || configuredSecret.trim().length < 32) {
      throw new Error("BETTER_AUTH_SECRET yapılandırılmalıdır ve en az 32 karakter olmalıdır.");
    }
    return configuredSecret;
  }
  return configuredSecret || DEFAULT_DEV_SECRET;
}

export function resolveAuthBaseUrl(request?: Request): string {
  const configured = readServerSecret("BETTER_AUTH_URL");
  if (configured) {
    return configured;
  }
  if (request) {
    return new URL(request.url).origin;
  }
  return "http://localhost:5173";
}

/**
 * Better Auth örneğini fabrika deseniyle oluşturur.
 * `IDatabaseAdapter` soyutlaması sayesinde yerel SQLite ve Cloudflare D1 ile uyumludur.
 * Cloudflare üzerinde `CF-Connecting-IP` başlığını ve varsa `ctx.waitUntil` kancasını kullanır.
 */
export function createAuthInstance({
  adapter,
  emailProvider = getActiveRequestRuntime()?.emailProvider ?? getNodeLocalEmailProvider(),
  baseURL = resolveAuthBaseUrl(),
  secret,
  waitUntil = getActiveRequestRuntime()?.waitUntil,
}: AuthConfigOptions) {
  const authSecret = resolveAuthSecret(secret);
  const { db } = adapter;
  const isHttps = baseURL.startsWith("https://");
  const verificationExpiresInSec = 3600;

  return betterAuth({
    appName: "POK.COM.TR",
    baseURL,
    basePath: "/api/auth",
    secret: authSecret,
    trustedOrigins: [
      baseURL,
      "https://pok.com.tr",
      "https://*.workers.dev",
      "http://localhost:5173",
      "http://localhost:4173",
      "http://localhost:8787",
    ],
    database: drizzleAdapter(db, {
      provider: "sqlite",
      transaction: false,
      schema: {
        users,
        sessions,
        accounts,
        verification_tokens: verificationTokens,
      },
    }),
    user: {
      modelName: "users",
      additionalFields: {
        firstName: {
          type: "string",
          required: true,
          fieldName: "firstName",
        },
        lastName: {
          type: "string",
          required: true,
          fieldName: "lastName",
        },
        role: {
          type: "string",
          required: false,
          defaultValue: "customer",
          input: false,
          fieldName: "role",
        },
        accountStatus: {
          type: "string",
          required: false,
          defaultValue: "pending_email",
          input: false,
          fieldName: "accountStatus",
        },
        mfaEnabled: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
          fieldName: "mfaEnabled",
        },
      },
      changeEmail: {
        enabled: true,
        updateEmailWithoutVerification: false,
      },
    },
    session: {
      modelName: "sessions",
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    account: {
      modelName: "accounts",
    },
    verification: {
      modelName: "verification_tokens",
      storeIdentifier: "hashed",
      storeInDatabase: true,
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 3600,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }, request) => {
        const origin = resolveAuthBaseUrl(request);
        const resetUrl = `${origin}/sifre-sifirla?token=${encodeURIComponent(token)}`;
        const safeResetHref = escapeHtml(resetUrl);
        const result = await emailProvider.send({
          to: user.email,
          subject: "POK.COM.TR — Şifre Sıfırlama Bağlantınız",
          templateKey: "password_reset",
          actionUrl: resetUrl,
          text: `Şifrenizi sıfırlamak için tek kullanımlık bağlantınız (1 saat geçerli): ${resetUrl}`,
          html: `<p>Şifrenizi sıfırlamak için aşağıdaki bağlantıya tıklayın:</p><p><a href="${safeResetHref}">${safeResetHref}</a></p>`,
        });
        if (!result.sent) {
          throw new APIError("INTERNAL_SERVER_ERROR", {
            message: "Şifre sıfırlama e-postası gönderilemedi.",
          });
        }
        await recordAuditLog(db, {
          actorUserId: user.id,
          action: "PASSWORD_RESET_REQUESTED",
          targetType: "user",
          targetId: user.id,
          request,
        });
      },
      onPasswordReset: async ({ user }, request) => {
        await recordAuditLog(db, {
          actorUserId: user.id,
          action: "PASSWORD_RESET_COMPLETED",
          targetType: "user",
          targetId: user.id,
          request,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      expiresIn: verificationExpiresInSec,
      sendVerificationEmail: async ({ user, token }, request) => {
        const origin = resolveAuthBaseUrl(request);
        const verifyUrl = `${origin}/eposta-dogrula?token=${encodeURIComponent(token)}`;

        await adapter.storeEmailVerificationTokenHash(token, user.id, verificationExpiresInSec);

        const safeName = escapeHtml(user.name);
        const safeVerifyHref = escapeHtml(verifyUrl);
        const result = await emailProvider.send({
          to: user.email,
          subject: "POK.COM.TR — E-posta Adresinizi Doğrulayın",
          templateKey: "email_verification",
          actionUrl: verifyUrl,
          text: `POK hesabınızı aktifleştirmek için bağlantıya tıklayın (1 saat geçerli): ${verifyUrl}`,
          html: `<p>Merhaba ${safeName},</p><p>E-posta adresinizi doğrulamak için tıklayın: <a href="${safeVerifyHref}">${safeVerifyHref}</a></p>`,
        });

        if (!result.sent) {
          await recordAuditLog(db, {
            actorUserId: user.id,
            action: "EMAIL_VERIFICATION_SEND_FAILED",
            targetType: "user",
            targetId: user.id,
            outcome: "failed",
            details: { errorCode: result.errorCode ?? "SEND_FAILED" },
            request,
          });
          throw new APIError("SERVICE_UNAVAILABLE", {
            message: "Doğrulama e-postası gönderilemedi; hesabınız henüz aktifleştirilmedi.",
          });
        }
      },
      afterEmailVerification: async (user, request) => {
        const customerCode = await adapter.assignCustomerCode(user.id);
        await recordAuditLog(db, {
          actorUserId: user.id,
          actorRole: "customer",
          action: "EMAIL_VERIFIED_AND_CUSTOMER_ASSIGNED",
          targetType: "customer",
          targetId: customerCode,
          request,
        });
      },
    },
    advanced: {
      cookiePrefix: "pok",
      useSecureCookies: isHttps,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      },
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip"],
      },
      ...(waitUntil
        ? {
            backgroundTasks: {
              handler: waitUntil,
            },
          }
        : {}),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              role: "customer",
              accountStatus: "pending_email",
              mfaEnabled: false,
            },
          }),
        },
      },
      session: {
        create: {
          before: async (session) => {
            const [row] = await db
              .select()
              .from(users)
              .where(eq(users.id, session.userId))
              .limit(1);

            if (!row) return false;
            if (!row.emailVerified || row.accountStatus === "pending_email") {
              throw new APIError("FORBIDDEN", {
                message: "Giriş yapabilmek için önce e-posta adresinizi doğrulamalısınız.",
              });
            }
            if (row.accountStatus === "suspended") {
              throw new APIError("FORBIDDEN", {
                message: "Hesabınız askıya alınmıştır. Destek birimiyle iletişime geçin.",
              });
            }
            if (row.accountStatus === "deleted") {
              throw new APIError("FORBIDDEN", {
                message: "Bu hesap kapatılmıştır.",
              });
            }
          },
          after: async (session) => {
            await db
              .update(users)
              .set({ lastLoginAt: new Date(), updatedAt: new Date() })
              .where(eq(users.id, session.userId));
          },
        },
      },
    },
  });
}

let cachedAuth: ReturnType<typeof createAuthInstance> | null = null;
let cachedAuthBaseUrl: string | null = null;

/**
 * Cloudflare Workers ortamında her istek için request-scoped `env.DB` binding ile yeni
 * Better Auth örneği döner (global DB/auth önbelleği tutulmaz).
 * Yerel Node/Vitest ortamında test performansı için yerel önbelleği kullanır.
 */
export function getAuth(request?: Request) {
  const baseURL = resolveAuthBaseUrl(request);
  const activeRuntime = getActiveRequestRuntime();
  if (activeRuntime) {
    return createAuthInstance({
      adapter: activeRuntime.adapter,
      emailProvider: activeRuntime.emailProvider,
      baseURL,
      secret: activeRuntime.secrets.BETTER_AUTH_SECRET,
      waitUntil: activeRuntime.waitUntil,
    });
  }
  if (!cachedAuth || cachedAuthBaseUrl !== baseURL) {
    const { adapter } = getLocalDatabase();
    cachedAuth = createAuthInstance({ adapter, baseURL });
    cachedAuthBaseUrl = baseURL;
  }
  return cachedAuth;
}

export function resetAuthCacheForTests() {
  cachedAuth = null;
  cachedAuthBaseUrl = null;
}
