import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, like, or } from "drizzle-orm";
import type { AppDatabase } from "~/server/db/ports";
import {
  auditLogs,
  consentRecords,
  customers,
  projects,
  sessions,
  users,
  type AccountStatus,
  type AppRoleCode,
} from "~/server/db/schema";
import { recordAuditLog } from "~/server/services/security";

export interface CustomerListFilter {
  search?: string;
  status?: "all" | AccountStatus;
  emailVerified?: "all" | "verified" | "unverified";
  sortOrder?: "desc" | "asc";
  page?: number;
  pageSize?: number;
}

export async function listCustomers(db: AppDatabase, filter: CustomerListFilter = {}) {
  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filter.pageSize ?? 15));
  const offset = (page - 1) * pageSize;

  const conditions = [];
  if (filter.status && filter.status !== "all") {
    conditions.push(eq(users.accountStatus, filter.status));
  }
  if (filter.emailVerified === "verified") {
    conditions.push(eq(users.emailVerified, true));
  } else if (filter.emailVerified === "unverified") {
    conditions.push(eq(users.emailVerified, false));
  }
  if (filter.search && filter.search.trim().length > 0) {
    const q = `%${filter.search.trim()}%`;
    conditions.push(
      or(
        like(users.name, q),
        like(users.firstName, q),
        like(users.lastName, q),
        like(users.email, q),
        like(customers.customerCode, q),
      ),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const orderExpr = filter.sortOrder === "asc" ? asc(users.createdAt) : desc(users.createdAt);

  const [{ total }] = await db
    .select({ total: count() })
    .from(users)
    .leftJoin(customers, eq(customers.userId, users.id))
    .where(whereClause);

  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      emailVerified: users.emailVerified,
      accountStatus: users.accountStatus,
      role: users.role,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
      suspendedReason: users.suspendedReason,
      customerId: customers.id,
      customerCode: customers.customerCode,
      phone: customers.phone,
      companyName: customers.companyName,
    })
    .from(users)
    .leftJoin(customers, eq(customers.userId, users.id))
    .where(whereClause)
    .orderBy(orderExpr)
    .limit(pageSize)
    .offset(offset);

  return {
    rows,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getCustomerDetail(db: AppDatabase, userId: string) {
  const [account] = await db
    .select({
      userId: users.id,
      name: users.name,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      emailVerified: users.emailVerified,
      accountStatus: users.accountStatus,
      role: users.role,
      mfaEnabled: users.mfaEnabled,
      suspendedReason: users.suspendedReason,
      suspendedAt: users.suspendedAt,
      deletedAt: users.deletedAt,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
      customerId: customers.id,
      customerCode: customers.customerCode,
      phone: customers.phone,
      companyName: customers.companyName,
    })
    .from(users)
    .leftJoin(customers, eq(customers.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);

  if (!account) return null;

  const userSessions = await db
    .select({
      id: sessions.id,
      expiresAt: sessions.expiresAt,
      ipAddress: sessions.ipAddress,
      userAgent: sessions.userAgent,
      createdAt: sessions.createdAt,
    })
    .from(sessions)
    .where(eq(sessions.userId, userId))
    .orderBy(desc(sessions.createdAt));

  const consents = await db
    .select()
    .from(consentRecords)
    .where(eq(consentRecords.userId, userId))
    .orderBy(desc(consentRecords.createdAt));

  const logs = await db
    .select()
    .from(auditLogs)
    .where(or(eq(auditLogs.targetId, userId), eq(auditLogs.actorUserId, userId)))
    .orderBy(desc(auditLogs.createdAt))
    .limit(30);

  const userProjects = account.customerId
    ? await db
        .select()
        .from(projects)
        .where(eq(projects.customerId, account.customerId))
        .orderBy(desc(projects.createdAt))
    : [];

  return {
    account,
    sessions: userSessions,
    consents,
    auditLogs: logs,
    projects: userProjects,
  };
}

export async function suspendCustomerAccount(
  db: AppDatabase,
  params: {
    targetUserId: string;
    reason: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const now = new Date();
  await db
    .update(users)
    .set({
      accountStatus: "suspended",
      suspendedReason: params.reason.trim(),
      suspendedAt: now,
      updatedAt: now,
    })
    .where(eq(users.id, params.targetUserId));

  // Askıya alınan hesabın açık oturumlarını iptal et
  await db.delete(sessions).where(eq(sessions.userId, params.targetUserId));

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "CUSTOMER_ACCOUNT_SUSPENDED",
    targetType: "user",
    targetId: params.targetUserId,
    description: params.reason.trim(),
    details: { reason: params.reason.trim() },
    request: params.request,
  });
}

export async function reactivateCustomerAccount(
  db: AppDatabase,
  params: {
    targetUserId: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const [target] = await db.select().from(users).where(eq(users.id, params.targetUserId)).limit(1);
  if (!target) throw new Error("Kullanıcı bulunamadı.");

  const nextStatus: AccountStatus = target.emailVerified ? "active" : "pending_email";
  const now = new Date();

  await db
    .update(users)
    .set({
      accountStatus: nextStatus,
      suspendedReason: null,
      suspendedAt: null,
      deletedAt: null,
      updatedAt: now,
    })
    .where(eq(users.id, params.targetUserId));

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "CUSTOMER_ACCOUNT_REACTIVATED",
    targetType: "user",
    targetId: params.targetUserId,
    description: `Hesap durumu '${nextStatus}' olarak güncellendi.`,
    request: params.request,
  });
}

/**
 * Yasal saklama yükümlülükleri nedeniyle ilişkili müşteri/sipariş/onay verilerini fiziksel olarak silmez;
 * hesabı soft-delete (`deleted`) durumuna geçirir ve aktif oturumları kapatır.
 */
export async function softDeleteCustomerAccount(
  db: AppDatabase,
  params: {
    targetUserId: string;
    reason: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const now = new Date();
  await db
    .update(users)
    .set({
      accountStatus: "deleted",
      suspendedReason: params.reason.trim(),
      deletedAt: now,
      updatedAt: now,
    })
    .where(eq(users.id, params.targetUserId));

  await db.delete(sessions).where(eq(sessions.userId, params.targetUserId));

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "CUSTOMER_ACCOUNT_SOFT_DELETED",
    targetType: "user",
    targetId: params.targetUserId,
    description: params.reason.trim(),
    details: { retentionPreserved: true },
    request: params.request,
  });
}

export async function revokeUserSessionsByAdmin(
  db: AppDatabase,
  params: {
    targetUserId: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  await db.delete(sessions).where(eq(sessions.userId, params.targetUserId));
  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "ADMIN_REVOKED_USER_SESSIONS",
    targetType: "user",
    targetId: params.targetUserId,
    description: "Kullanıcının tüm aktif oturumları yönetici tarafından sonlandırıldı.",
    request: params.request,
  });
}

export async function changeUserRoleByAdmin(
  db: AppDatabase,
  params: {
    targetUserId: string;
    newRole: AppRoleCode;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  if (params.actorRole !== "admin") {
    throw new Error("Rol değiştirme yetkisi yalnızca yöneticilere (admin) aittir.");
  }
  const [target] = await db.select().from(users).where(eq(users.id, params.targetUserId)).limit(1);
  if (!target) throw new Error("Kullanıcı bulunamadı.");

  await db
    .update(users)
    .set({ role: params.newRole, updatedAt: new Date() })
    .where(eq(users.id, params.targetUserId));

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "USER_ROLE_CHANGED",
    targetType: "user",
    targetId: params.targetUserId,
    description: `Rol '${target.role}' -> '${params.newRole}' olarak değiştirildi.`,
    details: { fromRole: target.role, toRole: params.newRole },
    request: params.request,
  });
}

export async function updateUserEmailWithReverificationByAdmin(
  db: AppDatabase,
  params: {
    targetUserId: string;
    newEmail: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const normalized = params.newEmail.trim().toLowerCase();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalized))
    .limit(1);
  if (existing && existing.id !== params.targetUserId) {
    throw new Error("Bu e-posta adresi başka bir hesapta kullanılmaktadır.");
  }

  await db
    .update(users)
    .set({
      email: normalized,
      emailVerified: false,
      accountStatus: "pending_email",
      updatedAt: new Date(),
    })
    .where(eq(users.id, params.targetUserId));

  // Yeniden doğrulama gerektirdiği için mevcut oturumlar kapatılır
  await db.delete(sessions).where(eq(sessions.userId, params.targetUserId));

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "ADMIN_EMAIL_CHANGED_REVERIFICATION_REQUIRED",
    targetType: "user",
    targetId: params.targetUserId,
    description: "E-posta değiştirildi; yeniden doğrulama durumuna alındı.",
    request: params.request,
  });
  return { emailVerified: false, accountStatus: "pending_email" as const, id: randomUUID() };
}
