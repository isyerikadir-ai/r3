import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import type Database from "better-sqlite3";
import type { AppDatabase } from "~/server/db/client";
import { accounts, sessions, users, verificationTokens } from "~/server/db/schema";
import { getLocalDatabase } from "~/server/db/client";
import { getLocalEmailProvider, type IEmailProvider } from "~/server/services/email";
import {
  assignCustomerCodeAtomic,
  storeEmailVerificationTokenHash,
} from "~/server/services/customerCode";
import { recordAuditLog } from "~/server/services/security";

export interface AuthConfigOptions {
  db: AppDatabase;
  sqlite: Database.Database;
  emailProvider?: IEmailProvider;
  baseURL?: string;
  secret?: string;
}

const DEFAULT_DEV_SECRET = "pok-local-dev-only-secret-change-in-production-32bytes";

export function resolveAuthBaseUrl(request?: Request): string {
  if (process.env.BETTER_AUTH_URL) {
    return process.env.BETTER_AUTH_URL;
  }
  if (request) {
    return new URL(request.url).origin;
  }
  return "http://localhost:5173";
}

/**
 * Better Auth örneğini fabrika deseniyle oluşturur (Aşama 7'de Workers env bağlamına uyumlu).
 * Not: Özel scryptSync override yapılmaz; Better Auth'ın yerleşik scrypt parola hashlemesi kullanılır.
 */
export function createAuthInstance({
  db,
  sqlite,
  emailProvider = getLocalEmailProvider(),
  baseURL = resolveAuthBaseUrl(),
  secret = process.env.BETTER_AUTH_SECRET || DEFAULT_DEV_SECRET,
}: AuthConfigOptions) {
  const isHttps = baseURL.startsWith("https://");
  const verificationExpiresInSec = 3600;

  return betterAuth({
    appName: "POK.COM.TR",
    baseURL,
    basePath: "/api/auth",
    secret,
    trustedOrigins: [baseURL, "https://pok.com.tr", "http://localhost:5173", "http://localhost:4173"],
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
      expiresIn: 60 * 60 * 24 * 7, // 7 gün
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
        const result = await emailProvider.send({
          to: user.email,
          subject: "POK.COM.TR — Şifre Sıfırlama Bağlantınız",
          templateKey: "password_reset",
          actionUrl: resetUrl,
          text: `Şifrenizi sıfırlamak için tek kullanımlık bağlantınız (1 saat geçerli): ${resetUrl}`,
          html: `<p>Şifrenizi sıfırlamak için aşağıdaki bağlantıya tıklayın:</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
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

        // Tek kullanımlık doğrulama için hash'lenmiş token kaydı oluştur
        storeEmailVerificationTokenHash(sqlite, token, user.id, verificationExpiresInSec);

        const result = await emailProvider.send({
          to: user.email,
          subject: "POK.COM.TR — E-posta Adresinizi Doğrulayın",
          templateKey: "email_verification",
          actionUrl: verifyUrl,
          text: `POK hesabınızı aktifleştirmek için bağlantıya tıklayın (1 saat geçerli): ${verifyUrl}`,
          html: `<p>Merhaba ${user.name},</p><p>E-posta adresinizi doğrulamak için tıklayın: <a href="${verifyUrl}">${verifyUrl}</a></p>`,
        });

        if (!result.sent) {
          await recordAuditLog(db, {
            actorUserId: user.id,
            action: "EMAIL_VERIFICATION_SEND_FAILED",
            targetType: "user",
            targetId: user.id,
            details: { errorCode: result.errorCode ?? "SEND_FAILED" },
            request,
          });
          throw new APIError("SERVICE_UNAVAILABLE", {
            message: "Doğrulama e-postası gönderilemedi; hesabınız henüz aktifleştirilmedi.",
          });
        }
      },
      afterEmailVerification: async (user, request) => {
        const customerCode = assignCustomerCodeAtomic(sqlite, user.id);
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
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            // Herkese açık kayıttan hiçbir zaman admin/support veya active durum atanamaz
            return {
              data: {
                ...user,
                role: "customer",
                accountStatus: "pending_email",
                mfaEnabled: false,
              },
            };
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const dbUser = await db.query.users?.findFirst?.({
              where: eq(users.id, session.userId),
            });
            const row =
              dbUser ??
              (await db.select().from(users).where(eq(users.id, session.userId)).limit(1))[0];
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
        },
      },
    },
  });
}

let cachedAuth: ReturnType<typeof createAuthInstance> | null = null;
let cachedAuthBaseUrl: string | null = null;

export function getAuth(request?: Request) {
  const baseURL = resolveAuthBaseUrl(request);
  if (!cachedAuth || cachedAuthBaseUrl !== baseURL) {
    const { db, sqlite } = getLocalDatabase();
    cachedAuth = createAuthInstance({ db, sqlite, baseURL });
    cachedAuthBaseUrl = baseURL;
  }
  return cachedAuth;
}

export function resetAuthCacheForTests() {
  cachedAuth = null;
  cachedAuthBaseUrl = null;
}
