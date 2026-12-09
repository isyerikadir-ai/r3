import { eq } from "drizzle-orm";
import type { IDatabaseAdapter } from "~/server/db/ports";
import { createAuthInstance } from "~/server/auth/auth";
import { users } from "~/server/db/schema";
import { recordAuditLog } from "~/server/services/security";

/**
 * Mevcut bir kullanıcıya yalnızca kontrollü sunucu tarafı işlemle admin yetkisi atar.
 * Herkese açık kayıt veya profil uçlarından asla çağrılmaz.
 */
export async function promoteUserToAdminServerOnly(
  db: IDatabaseAdapter["db"],
  userId: string,
  actorNote = "server-seed",
) {
  await db
    .update(users)
    .set({ role: "admin", updatedAt: new Date() })
    .where(eq(users.id, userId));

  await recordAuditLog(db, {
    actorUserId: null,
    actorRole: "system",
    action: "ADMIN_ROLE_GRANTED_SERVER_ONLY",
    targetType: "user",
    targetId: userId,
    description: `Sunucu tarafı admin ataması (${actorNote})`,
    details: { source: actorNote },
  });
}

/**
 * Tekrarlanabilir (idempotent) ilk yönetici hesabı oluşturma yardımcısı.
 * Parola veya sırlar kaynak koda yazılmaz; yalnızca ortam değişkeni veya CLI parametresiyle verilir.
 * Tekrar çalıştırıldığında mükerrer yönetici oluşturmaz.
 */
export async function ensureInitialAdminAccount(params: {
  adapter: IDatabaseAdapter;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const { adapter } = params;
  const { db } = adapter;

  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existing) {
    if (existing.role !== "admin" || !existing.emailVerified || existing.accountStatus !== "active") {
      await db
        .update(users)
        .set({
          role: "admin",
          emailVerified: true,
          accountStatus: "active",
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id));
      await adapter.assignCustomerCode(existing.id);
      await recordAuditLog(db, {
        actorUserId: existing.id,
        actorRole: "system",
        action: "ADMIN_BOOTSTRAP_IDEMPOTENT_UPDATE",
        targetType: "user",
        targetId: existing.id,
        description: "Mevcut hesap kontrollü biçimde yönetici olarak güncellendi.",
      });
    }
    return { userId: existing.id, created: false };
  }

  const auth = createAuthInstance({ adapter });
  const created = await auth.api.signUpEmail({
    body: {
      name: `${params.firstName.trim()} ${params.lastName.trim()}`,
      firstName: params.firstName.trim(),
      lastName: params.lastName.trim(),
      email: normalizedEmail,
      password: params.password,
    },
  });

  if (!created?.user?.id) {
    throw new Error("İlk yönetici hesabı oluşturulamadı.");
  }

  await db
    .update(users)
    .set({
      role: "admin",
      emailVerified: true,
      accountStatus: "active",
      updatedAt: new Date(),
    })
    .where(eq(users.id, created.user.id));

  await adapter.assignCustomerCode(created.user.id);
  await recordAuditLog(db, {
    actorUserId: created.user.id,
    actorRole: "system",
    action: "INITIAL_ADMIN_BOOTSTRAPPED",
    targetType: "user",
    targetId: created.user.id,
    description: "İlk yönetici hesabı kontrollü sunucu seed işlemiyle oluşturuldu.",
  });

  return { userId: created.user.id, created: true };
}
