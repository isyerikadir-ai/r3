import { eq } from "drizzle-orm";
import type { AppDatabase } from "~/server/db/client";
import { users } from "~/server/db/schema";
import { recordAuditLog } from "~/server/services/security";

/**
 * Yalnızca kontrollü sunucu tarafı seed / yönetim işlemleriyle admin yetkisi atar.
 * Herkese açık kayıt veya profil uçlarından asla çağrılmaz.
 */
export async function promoteUserToAdminServerOnly(
  db: AppDatabase,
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
    details: { source: actorNote },
  });
}
