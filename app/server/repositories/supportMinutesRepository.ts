import { and, desc, eq, inArray } from "drizzle-orm";
import { getAdapterForDb } from "~/server/db/client";
import type { AppDatabase, AtomicExecutionOptions, IDatabaseAdapter } from "~/server/db/ports";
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
import { buildAuditLogStep, hashClientIp, recordAuditLog } from "~/server/services/security";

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
    atomicOptions?: AtomicExecutionOptions;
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

  const nowMs = Date.now();
  const validUntilMs =
    params.validDays && params.validDays > 0
      ? nowMs + params.validDays * 24 * 60 * 60_000
      : null;

  const entitlementId = crypto.randomUUID();
  const adapter = getAdapterForDb(db);
  await adapter.executeAtomic(
    [
      {
        sql: `INSERT INTO support_entitlements
              (id, customer_id, subscription_id, order_id, pok_order_id, total_minutes, used_minutes, valid_from_utc, valid_until_utc, granted_reason, granted_by_user_id, status)
              VALUES (?, ?, NULL, NULL, NULL, ?, 0, ?, ?, ?, ?, 'active')`,
        params: [
          entitlementId,
          cust.id,
          params.totalMinutes,
          nowMs,
          validUntilMs,
          reason,
          params.actorUserId,
        ],
      },
      {
        sql: `INSERT INTO support_usage
              (id, entitlement_id, customer_id, session_id, idempotency_key, delta_minutes, reason_type, note, actor_user_id, created_at)
              VALUES (?, ?, ?, NULL, ?, ?, 'admin_grant', ?, ?, ?)`,
        params: [
          crypto.randomUUID(),
          entitlementId,
          cust.id,
          `admin-grant:${entitlementId}`,
          params.totalMinutes,
          reason,
          params.actorUserId,
          nowMs,
        ],
      },
      buildAuditLogStep({
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: "ADMIN_SUPPORT_ENTITLEMENT_GRANTED",
        targetType: "customer",
        targetId: cust.id,
        description: `${cust.customerCode} için +${params.totalMinutes} dk destek hakkı tanımlandı.`,
        details: { entitlementId, totalMinutes: params.totalMinutes, reason },
        request: params.request,
        nowMs,
      }),
    ],
    params.atomicOptions,
  );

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
      idempotencyKey: `admin-adj:${crypto.randomUUID()}`,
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

  const sessionId = crypto.randomUUID();
  const nowMs = Date.now();
  const adapter = getAdapterForDb(db);
  await adapter.executeAtomic([
    {
      sql: `INSERT INTO support_sessions
            (id, ticket_id, appointment_id, customer_id, agent_user_id, channel, started_at_utc, paused_total_sec, active_minutes, billed_minutes, billing_settled, problem_summary, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?, 'active')`,
      params: [
        sessionId,
        ticket.id,
        params.appointmentId ?? null,
        ticket.customerId,
        params.actorUserId,
        params.channel,
        nowMs,
        params.problemSummary?.trim() || ticket.subject,
      ],
    },
    buildAuditLogStep({
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      action: "SUPPORT_SESSION_STARTED",
      targetType: "support_session",
      targetId: sessionId,
      description: `${ticket.ticketCode} için ${params.channel} teknik destek oturumu başlatıldı.`,
      request: params.request,
      nowMs,
    }),
  ]);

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

  const nowMs = Date.now();
  const adapter = getAdapterForDb(db);
  if (params.action === "pause" && sess.status === "active") {
    await adapter.executeAtomic([
      {
        sql: `UPDATE support_sessions SET status = 'paused', paused_at_utc = ? WHERE id = ? AND status = 'active'`,
        params: [nowMs, sess.id],
        minChanges: 1,
        conflictMessage: "Oturum durumu eşzamanlı değiştiği için duraklatılamadı.",
      },
      buildAuditLogStep({
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: "SUPPORT_SESSION_PAUSED",
        targetType: "support_session",
        targetId: sess.id,
        request: params.request,
        nowMs,
      }),
    ]);
  } else if (params.action === "resume" && sess.status === "paused") {
    const extraPauseSec = sess.pausedAtUtc
      ? Math.max(0, Math.floor((nowMs - sess.pausedAtUtc.getTime()) / 1000))
      : 0;
    await adapter.executeAtomic([
      {
        sql: `UPDATE support_sessions
              SET status = 'active', paused_at_utc = NULL, paused_total_sec = ?
              WHERE id = ? AND status = 'paused'`,
        params: [sess.pausedTotalSec + extraPauseSec, sess.id],
        minChanges: 1,
        conflictMessage: "Oturum durumu eşzamanlı değiştiği için devam ettirilemedi.",
      },
      buildAuditLogStep({
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: "SUPPORT_SESSION_RESUMED",
        targetType: "support_session",
        targetId: sess.id,
        request: params.request,
        nowMs,
      }),
    ]);
  } else {
    throw new Error("Oturum durumu bu işlem için uygun değil.");
  }
}

/**
 * Sunucu zamanını esas alarak oturumu atomik olarak tamamlar ve yalnızca gerektiğinde
 * idempotent (`idempotencyKey: session-settle:<sessionId>`) biçimde dakika düşer.
 * Yetersiz bakiye veya hata durumunda oturum yarı tamamlanmış halde bırakılmaz;
 * aynı oturum asla ikinci kez ücretlendirilmez.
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

  if (sess.status === "completed") {
    return {
      activeMinutes: sess.activeMinutes,
      billedMinutes: sess.billedMinutes,
      duplicate: true,
    };
  }

  const nowMs = Date.now();
  let totalPausedSec = sess.pausedTotalSec;
  if (sess.status === "paused" && sess.pausedAtUtc) {
    totalPausedSec += Math.max(0, Math.floor((nowMs - sess.pausedAtUtc.getTime()) / 1000));
  }
  const elapsedMs = Math.max(0, nowMs - sess.startedAtUtc.getTime() - totalPausedSec * 1000);
  const serverComputedMin =
    params.explicitMinutes !== undefined && params.explicitMinutes !== null
      ? Math.max(0, Math.floor(params.explicitMinutes))
      : Math.max(1, Math.ceil(elapsedMs / 60_000));

  const settings = await getSystemSettings(db);
  const shouldBill =
    params.billMinutes === true ||
    (params.billMinutes !== false &&
      settings.sessionAutoDeductOnComplete &&
      !(sess.channel === "whatsapp" && settings.whatsappDeductionPolicy !== "technical_work_only"));

  const resolutionText = params.resolutionSummary?.trim() || sess.resolutionSummary || null;

  if (shouldBill && serverComputedMin > 0) {
    const deductRes = await adapter.deductSupportMinutesAtomic({
      customerId: sess.customerId,
      sessionId: sess.id,
      minutesToDeduct: serverComputedMin,
      idempotencyKey: `session-settle:${sess.id}`,
      reasonType: sess.channel === "whatsapp" ? "whatsapp_technical_work" : "session_deduction",
      note: resolutionText || `${sess.channel} teknik destek oturumu`,
      actorUserId: params.actorUserId,
      completeSession: {
        endedAtUtcMs: nowMs,
        pausedTotalSec: totalPausedSec,
        activeMinutes: serverComputedMin,
        resolutionSummary: resolutionText,
        auditLogId: crypto.randomUUID(),
        auditActorUserId: params.actorUserId,
        auditActorRole: params.actorRole,
        auditDescription: `Destek oturumu tamamlandı (${serverComputedMin} dk çalıştı, düşülen: ${serverComputedMin} dk).`,
        auditIpHash: params.request ? hashClientIp(params.request) : null,
      },
    });
    if (!deductRes.ok) {
      throw new Error(deductRes.message);
    }
    return {
      activeMinutes: serverComputedMin,
      billedMinutes: deductRes.deducted,
      duplicate: deductRes.duplicate,
    };
  }

  try {
    await adapter.executeAtomic([
      {
        sql: `UPDATE support_sessions
              SET status = 'completed',
                  ended_at_utc = ?,
                  paused_at_utc = NULL,
                  paused_total_sec = ?,
                  active_minutes = ?,
                  resolution_summary = COALESCE(?, resolution_summary)
              WHERE id = ? AND status != 'completed'`,
        params: [nowMs, totalPausedSec, serverComputedMin, resolutionText, sess.id],
        minChanges: 1,
        conflictMessage: "Destek oturumu başka bir işlem tarafından zaten tamamlandı.",
      },
      buildAuditLogStep({
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: "SUPPORT_SESSION_COMPLETED",
        targetType: "support_session",
        targetId: sess.id,
        description: `Destek oturumu ücret düşülmeden tamamlandı (${serverComputedMin} dk çalıştı, düşülen: 0 dk).`,
        request: params.request,
        nowMs,
      }),
    ]);
  } catch {
    const [recheck] = await db
      .select()
      .from(supportSessions)
      .where(eq(supportSessions.id, sess.id))
      .limit(1);
    if (recheck?.status === "completed") {
      return {
        activeMinutes: recheck.activeMinutes,
        billedMinutes: recheck.billedMinutes,
        duplicate: true,
      };
    }
    throw new Error("Destek oturumu tamamlanamadı.");
  }

  return { activeMinutes: serverComputedMin, billedMinutes: 0, duplicate: false };
}

export async function listSupportOverviewForStaff(db: AppDatabase) {
  const [sessions, openSessions, entitlementRows, usageRows, openTickets] = await Promise.all([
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
        session: supportSessions,
        customerCode: customers.customerCode,
        customerName: users.name,
        ticketCode: supportTickets.ticketCode,
      })
      .from(supportSessions)
      .innerJoin(customers, eq(supportSessions.customerId, customers.id))
      .innerJoin(users, eq(customers.userId, users.id))
      .innerJoin(supportTickets, eq(supportSessions.ticketId, supportTickets.id))
      .where(inArray(supportSessions.status, ["active", "paused"]))
      .orderBy(desc(supportSessions.startedAtUtc))
      .limit(50),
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
      .orderBy(desc(supportTickets.createdAt))
      .limit(100),
  ]);

  return { sessions, openSessions, entitlementRows, usageRows, openTickets };
}
