import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { AppDatabase, IDatabaseAdapter } from "~/server/db/ports";
import {
  customers,
  subscriptions,
  supportEntitlements,
  supportSessions,
  supportTickets,
  supportUsage,
  users,
  type AppRoleCode,
} from "~/server/db/schema";
import { getSystemSettings } from "~/server/repositories/settingsRepository";
import { recordAuditLog } from "~/server/services/security";

export async function getCustomerSupportBalance(db: AppDatabase, customerId: string) {
  const now = new Date();
  const [entitlements, usageRows, sessions, subs] = await Promise.all([
    db
      .select()
      .from(supportEntitlements)
      .where(eq(supportEntitlements.customerId, customerId))
      .orderBy(desc(supportEntitlements.validFromUtc)),
    db
      .select()
      .from(supportUsage)
      .where(eq(supportUsage.customerId, customerId))
      .orderBy(desc(supportUsage.createdAt))
      .limit(100),
    db
      .select()
      .from(supportSessions)
      .where(eq(supportSessions.customerId, customerId))
      .orderBy(desc(supportSessions.startedAtUtc))
      .limit(50),
    db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.customerId, customerId))
      .orderBy(desc(subscriptions.createdAt)),
  ]);

  const activeOrExhaustedValid = entitlements.filter(
    (e) =>
      (e.status === "active" || e.status === "exhausted") &&
      e.validFromUtc <= now &&
      (!e.validUntilUtc || e.validUntilUtc >= now),
  );

  const totalMinutes = activeOrExhaustedValid.reduce((sum, e) => sum + e.totalMinutes, 0);
  const usedMinutes = activeOrExhaustedValid.reduce((sum, e) => sum + e.usedMinutes, 0);
  const remainingMinutes = Math.max(0, totalMinutes - usedMinutes);

  return {
    totalMinutes,
    usedMinutes,
    remainingMinutes,
    entitlements,
    usageRows,
    sessions,
    subscriptions: subs,
  };
}

/**
 * Yönetici tarafından gerekçe ve audit kaydıyla müşteriye destek dakikası hakkı tanımlar.
 * Yalnızca Admin rolü yetkili olmalıdır.
 */
export async function grantSupportEntitlementByAdmin(
  db: AppDatabase,
  params: {
    customerId: string;
    totalMinutes: number;
    validDays?: number | null;
    reason: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  if (params.actorRole !== "admin") {
    throw new Error("Destek hakkı tanımlama yetkisi yalnızca yöneticilere (admin) aittir.");
  }
  const reason = params.reason.trim();
  if (!Number.isInteger(params.totalMinutes) || params.totalMinutes <= 0 || params.totalMinutes > 10000) {
    throw new Error("Tanımlanacak dakika miktarı 1 ile 10000 arasında pozitif tam sayı olmalıdır.");
  }
  if (reason.length < 5) {
    throw new Error("En az 5 karakterlik gerekçe zorunludur.");
  }

  const [cust] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, params.customerId))
    .limit(1);
  if (!cust) throw new Error("Müşteri bulunamadı.");

  const now = new Date();
  const validUntil =
    params.validDays && params.validDays > 0
      ? new Date(now.getTime() + params.validDays * 24 * 60 * 60_000)
      : null;

  const entitlementId = randomUUID();
  await db.insert(supportEntitlements).values({
    id: entitlementId,
    customerId: cust.id,
    subscriptionId: null,
    orderId: null,
    pokOrderId: null,
    totalMinutes: params.totalMinutes,
    usedMinutes: 0,
    validFromUtc: now,
    validUntilUtc: validUntil,
    grantedReason: reason,
    grantedByUserId: params.actorUserId,
    status: "active",
  });

  await db.insert(supportUsage).values({
    id: randomUUID(),
    entitlementId,
    customerId: cust.id,
    sessionId: null,
    idempotencyKey: `admin-grant:${entitlementId}`,
    deltaMinutes: params.totalMinutes,
    reasonType: "admin_grant",
    note: reason,
    actorUserId: params.actorUserId,
    createdAt: now,
  });

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "ADMIN_SUPPORT_ENTITLEMENT_GRANTED",
    targetType: "customer",
    targetId: cust.id,
    description: `${cust.customerCode} için +${params.totalMinutes} dk destek hakkı tanımlandı.`,
    details: { entitlementId, totalMinutes: params.totalMinutes, reason },
    request: params.request,
  });

  return entitlementId;
}

/**
 * Yönetici tarafından müşterinin aktif destek dakikasını düşme veya artırma düzeltmesi.
 * Negatif düşümde atomik işlem bakiye eksiye düşemez.
 */
export async function adjustSupportMinutesByAdmin(
  db: AppDatabase,
  adapter: IDatabaseAdapter,
  params: {
    customerId: string;
    deltaMinutes: number;
    reason: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  if (params.actorRole !== "admin") {
    throw new Error("Destek dakikası düzeltme yetkisi yalnızca yöneticilere (admin) aittir.");
  }
  const reason = params.reason.trim();
  if (!Number.isInteger(params.deltaMinutes) || params.deltaMinutes === 0) {
    throw new Error("Düzeltme miktarı sıfır dışında bir tam sayı olmalıdır.");
  }
  if (reason.length < 5) {
    throw new Error("En az 5 karakterlik düzeltme gerekçesi zorunludur.");
  }

  const [cust] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, params.customerId))
    .limit(1);
  if (!cust) throw new Error("Müşteri bulunamadı.");

  if (params.deltaMinutes < 0) {
    const res = await adapter.deductSupportMinutesAtomic({
      customerId: cust.id,
      minutesToDeduct: Math.abs(params.deltaMinutes),
      idempotencyKey: `admin-adj:${randomUUID()}`,
      reasonType: "admin_adjustment",
      note: reason,
      actorUserId: params.actorUserId,
    });
    if (!res.ok) throw new Error(res.message);
  } else {
    await grantSupportEntitlementByAdmin(db, {
      customerId: cust.id,
      totalMinutes: params.deltaMinutes,
      reason: `Yönetici Düzeltmesi (+): ${reason}`,
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      request: params.request,
    });
    return;
  }

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "ADMIN_SUPPORT_MINUTES_ADJUSTED",
    targetType: "customer",
    targetId: cust.id,
    description: `${cust.customerCode} için ${params.deltaMinutes} dk düzeltme uygulandı.`,
    details: { deltaMinutes: params.deltaMinutes, reason },
    request: params.request,
  });
}

// ============================================================================
// Destek Oturumları (AnyDesk / WhatsApp / Teknik Çalışma Sayacı)
// ============================================================================

export async function startSupportSessionByStaff(
  db: AppDatabase,
  params: {
    ticketId: string;
    appointmentId?: string | null;
    channel: "anydesk" | "whatsapp" | "other";
    problemSummary?: string | null;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const [ticket] = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.id, params.ticketId))
    .limit(1);
  if (!ticket) throw new Error("Destek talebi bulunamadı.");

  const sessionId = randomUUID();
  const now = new Date();
  await db.insert(supportSessions).values({
    id: sessionId,
    ticketId: ticket.id,
    appointmentId: params.appointmentId ?? null,
    customerId: ticket.customerId,
    agentUserId: params.actorUserId,
    channel: params.channel,
    startedAtUtc: now,
    pausedTotalSec: 0,
    activeMinutes: 0,
    billedMinutes: 0,
    billingSettled: false,
    problemSummary: params.problemSummary?.trim() || ticket.subject,
    status: "active",
  });

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "SUPPORT_SESSION_STARTED",
    targetType: "support_session",
    targetId: sessionId,
    description: `${ticket.ticketCode} için ${params.channel} teknik destek oturumu başlatıldı.`,
    request: params.request,
  });

  return sessionId;
}

export async function pauseOrResumeSupportSessionByStaff(
  db: AppDatabase,
  params: {
    sessionId: string;
    action: "pause" | "resume";
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const [sess] = await db
    .select()
    .from(supportSessions)
    .where(eq(supportSessions.id, params.sessionId))
    .limit(1);
  if (!sess) throw new Error("Destek oturumu bulunamadı.");

  const now = new Date();
  if (params.action === "pause" && sess.status === "active") {
    await db
      .update(supportSessions)
      .set({ status: "paused", pausedAtUtc: now })
      .where(eq(supportSessions.id, sess.id));
  } else if (params.action === "resume" && sess.status === "paused") {
    const extraPauseSec = sess.pausedAtUtc
      ? Math.max(0, Math.floor((now.getTime() - sess.pausedAtUtc.getTime()) / 1000))
      : 0;
    await db
      .update(supportSessions)
      .set({
        status: "active",
        pausedAtUtc: null,
        pausedTotalSec: sess.pausedTotalSec + extraPauseSec,
      })
      .where(eq(supportSessions.id, sess.id));
  } else {
    throw new Error("Oturum durumu bu işlem için uygun değil.");
  }

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: params.action === "pause" ? "SUPPORT_SESSION_PAUSED" : "SUPPORT_SESSION_RESUMED",
    targetType: "support_session",
    targetId: sess.id,
    request: params.request,
  });
}

/**
 * Sunucu zamanını esas alarak oturumu tamamlar ve yalnızca talep edildiğinde
 * idempotent (`idempotencyKey: session-settle:<sessionId>`) biçimde dakika düşer.
 * Aynı oturum asla ikinci kez ücretlendirilmez.
 */
export async function completeSupportSessionByStaff(
  db: AppDatabase,
  adapter: IDatabaseAdapter,
  params: {
    sessionId: string;
    resolutionSummary?: string | null;
    billMinutes?: boolean;
    explicitMinutes?: number | null;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const [sess] = await db
    .select()
    .from(supportSessions)
    .where(eq(supportSessions.id, params.sessionId))
    .limit(1);
  if (!sess) throw new Error("Destek oturumu bulunamadı.");

  const now = new Date();
  let finalActiveMinutes = sess.activeMinutes;
  let totalPausedSec = sess.pausedTotalSec;

  if (sess.status !== "completed") {
    if (sess.status === "paused" && sess.pausedAtUtc) {
      totalPausedSec += Math.max(0, Math.floor((now.getTime() - sess.pausedAtUtc.getTime()) / 1000));
    }
    const elapsedMs = Math.max(0, now.getTime() - sess.startedAtUtc.getTime() - totalPausedSec * 1000);
    const serverComputedMin =
      params.explicitMinutes !== undefined && params.explicitMinutes !== null
        ? Math.max(0, Math.floor(params.explicitMinutes))
        : Math.max(1, Math.ceil(elapsedMs / 60_000));

    finalActiveMinutes = serverComputedMin;
    await db
      .update(supportSessions)
      .set({
        status: "completed",
        endedAtUtc: now,
        pausedAtUtc: null,
        pausedTotalSec: totalPausedSec,
        activeMinutes: finalActiveMinutes,
        resolutionSummary: params.resolutionSummary?.trim() || sess.resolutionSummary,
      })
      .where(eq(supportSessions.id, sess.id));
  }

  const settings = await getSystemSettings(db);
  const shouldBill =
    params.billMinutes === true ||
    (params.billMinutes !== false &&
      settings.sessionAutoDeductOnComplete &&
      !(sess.channel === "whatsapp" && settings.whatsappDeductionPolicy !== "technical_work_only"));

  let billed = 0;
  let duplicate = false;

  if (shouldBill && finalActiveMinutes > 0) {
    const deductRes = await adapter.deductSupportMinutesAtomic({
      customerId: sess.customerId,
      sessionId: sess.id,
      minutesToDeduct: finalActiveMinutes,
      idempotencyKey: `session-settle:${sess.id}`,
      reasonType: sess.channel === "whatsapp" ? "whatsapp_technical_work" : "session_deduction",
      note: params.resolutionSummary?.trim() || `${sess.channel} teknik destek oturumu`,
      actorUserId: params.actorUserId,
    });
    if (!deductRes.ok) {
      throw new Error(deductRes.message);
    }
    billed = deductRes.deducted;
    duplicate = deductRes.duplicate;
  }

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "SUPPORT_SESSION_COMPLETED",
    targetType: "support_session",
    targetId: sess.id,
    description: `Destek oturumu tamamlandı (${finalActiveMinutes} dk çalıştı, düşülen: ${billed} dk${duplicate ? ", mükerrer engellendi" : ""}).`,
    request: params.request,
  });

  return { activeMinutes: finalActiveMinutes, billedMinutes: billed, duplicate };
}

export async function listSupportOverviewForStaff(db: AppDatabase) {
  const [sessions, entitlementRows, usageRows, openTickets] = await Promise.all([
    db
      .select({
        session: supportSessions,
        customerCode: customers.customerCode,
        customerName: users.name,
        ticketCode: supportTickets.ticketCode,
      })
      .from(supportSessions)
      .innerJoin(customers, eq(supportSessions.customerId, customers.id))
      .innerJoin(users, eq(customers.userId, users.id))
      .innerJoin(supportTickets, eq(supportSessions.ticketId, supportTickets.id))
      .orderBy(desc(supportSessions.startedAtUtc))
      .limit(100),
    db
      .select({
        entitlement: supportEntitlements,
        customerCode: customers.customerCode,
        customerName: users.name,
        customerEmail: users.email,
      })
      .from(supportEntitlements)
      .innerJoin(customers, eq(supportEntitlements.customerId, customers.id))
      .innerJoin(users, eq(customers.userId, users.id))
      .orderBy(desc(supportEntitlements.validFromUtc))
      .limit(100),
    db
      .select({
        usage: supportUsage,
        customerCode: customers.customerCode,
      })
      .from(supportUsage)
      .innerJoin(customers, eq(supportUsage.customerId, customers.id))
      .orderBy(desc(supportUsage.createdAt))
      .limit(100),
    db
      .select({
        id: supportTickets.id,
        ticketCode: supportTickets.ticketCode,
        subject: supportTickets.subject,
        customerCode: customers.customerCode,
      })
      .from(supportTickets)
      .innerJoin(customers, eq(supportTickets.customerId, customers.id))
      .where(and(eq(supportTickets.status, "open")))
      .orderBy(desc(supportTickets.createdAt)),
  ]);

  return { sessions, entitlementRows, usageRows, openTickets };
}
