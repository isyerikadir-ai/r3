import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, lt } from "drizzle-orm";
import type { AppDatabase, IDatabaseAdapter } from "~/server/db/ports";
import {
  appointmentSlotLocks,
  appointments,
  availabilityRules,
  blockedSlots,
  customers,
  supportTickets,
  users,
  type AppRoleCode,
  type AppointmentStatus,
} from "~/server/db/schema";
import { getSystemSettings } from "~/server/repositories/settingsRepository";
import { recordAuditLog } from "~/server/services/security";

// Turkey (Europe/Istanbul) has permanently been UTC+03:00 year-round since 2016.
const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;

export interface AvailableSlotOption {
  startUtcMs: number;
  endUtcMs: number;
  dateTr: string;
  dayOfWeekTr: number;
  timeLabelTr: string;
}

/**
 * Europe/Istanbul (YYYY-MM-DD ve HH:MM) yerel zamanını kesin UTC milisaniyesine çevirir.
 */
export function istanbulLocalToUtcMs(dateYmd: string, timeHm: string): number {
  const [y, m, d] = dateYmd.split("-").map((n) => Number.parseInt(n, 10));
  const [hh, mm] = timeHm.split(":").map((n) => Number.parseInt(n, 10));
  if (![y, m, d, hh, mm].every((n) => Number.isFinite(n))) {
    throw new Error("Geçersiz tarih veya saat biçimi.");
  }
  return Date.UTC(y, m - 1, d, hh, mm) - ISTANBUL_OFFSET_MS;
}

export function getIstanbulParts(utcMs: number) {
  const tr = new Date(utcMs + ISTANBUL_OFFSET_MS);
  const year = tr.getUTCFullYear();
  const month = String(tr.getUTCMonth() + 1).padStart(2, "0");
  const day = String(tr.getUTCDate()).padStart(2, "0");
  const hour = tr.getUTCHours();
  const minute = tr.getUTCMinutes();
  return {
    dayOfWeek: tr.getUTCDay(),
    dateYmd: `${year}-${month}-${day}`,
    timeHm: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    minutesFromMidnight: hour * 60 + minute,
  };
}

function parseHmToMinutes(hm: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(hm)) return null;
  const [h, m] = hm.split(":").map((n) => Number.parseInt(n, 10));
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function formatMinutesToHm(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export async function listAvailabilityRules(db: AppDatabase) {
  return db.select().from(availabilityRules).orderBy(asc(availabilityRules.dayOfWeek));
}

export async function updateAvailabilityRule(
  db: AppDatabase,
  params: {
    dayOfWeek: number;
    isOpen: boolean;
    startTimeTr: string | null;
    endTimeTr: string | null;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  if (params.dayOfWeek < 0 || params.dayOfWeek > 6) {
    throw new Error("Geçersiz haftanın günü.");
  }
  const startTr = params.startTimeTr?.trim() || null;
  const endTr = params.endTimeTr?.trim() || null;

  if (params.isOpen) {
    const startM = startTr ? parseHmToMinutes(startTr) : null;
    const endM = endTr ? parseHmToMinutes(endTr) : null;
    if (startM === null || endM === null || endM <= startM) {
      throw new Error("Açık günler için geçerli başlangıç ve bitiş saatleri (HH:MM) girilmelidir.");
    }
  }

  const ruleId = `rule-dow-${params.dayOfWeek}`;
  const now = new Date();
  const [existing] = await db
    .select()
    .from(availabilityRules)
    .where(eq(availabilityRules.dayOfWeek, params.dayOfWeek))
    .limit(1);

  if (existing) {
    await db
      .update(availabilityRules)
      .set({
        isOpen: params.isOpen,
        startTimeTr: params.isOpen ? startTr : null,
        endTimeTr: params.isOpen ? endTr : null,
        updatedAt: now,
      })
      .where(eq(availabilityRules.id, existing.id));
  } else {
    await db.insert(availabilityRules).values({
      id: ruleId,
      dayOfWeek: params.dayOfWeek,
      isOpen: params.isOpen,
      startTimeTr: params.isOpen ? startTr : null,
      endTimeTr: params.isOpen ? endTr : null,
      slotDurationMin: 0,
      updatedAt: now,
    });
  }

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "AVAILABILITY_RULE_UPDATED",
    targetType: "availability_rule",
    targetId: existing?.id ?? ruleId,
    description: `Gün ${params.dayOfWeek}: ${params.isOpen ? `${startTr}-${endTr} açık` : "kapalı/kararsız"}`,
    request: params.request,
  });
}

export async function listBlockedSlots(db: AppDatabase) {
  return db.select().from(blockedSlots).orderBy(asc(blockedSlots.startUtc));
}

export async function createBlockedSlot(
  db: AppDatabase,
  params: {
    startUtcMs: number;
    endUtcMs: number;
    reason: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  if (params.endUtcMs <= params.startUtcMs) {
    throw new Error("Kapatma bitiş zamanı başlangıçtan sonra olmalıdır.");
  }
  const blockId = randomUUID();
  await db.insert(blockedSlots).values({
    id: blockId,
    startUtc: new Date(params.startUtcMs),
    endUtc: new Date(params.endUtcMs),
    reason: params.reason.trim() || "Yönetici tarafından kapatıldı",
    createdBy: params.actorUserId,
    createdAt: new Date(),
  });

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "BLOCKED_SLOT_CREATED",
    targetType: "blocked_slot",
    targetId: blockId,
    description: params.reason.trim() || "Saat aralığı kapatıldı",
    request: params.request,
  });
  return blockId;
}

export async function deleteBlockedSlot(
  db: AppDatabase,
  params: { blockId: string; actorUserId: string; actorRole: AppRoleCode; request?: Request },
) {
  await db.delete(blockedSlots).where(eq(blockedSlots.id, params.blockId));
  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "BLOCKED_SLOT_REMOVED",
    targetType: "blocked_slot",
    targetId: params.blockId,
    request: params.request,
  });
}

/**
 * Europe/Istanbul saat diliminde müşteriye açık, dolu olmayan, kapatılmamış ve geçmişte kalmayan
 * randevu slotlarını hesaplar. Sistem ayarlarında `appointmentDurationMin` henüz kararlaştırılmadıysa
 * rezervasyonu kapalı tutar.
 */
export async function getAvailableBookingSlots(
  db: AppDatabase,
  options: { daysAhead?: number; nowMs?: number } = {},
) {
  const settings = await getSystemSettings(db);
  if (settings.appointmentDurationMin !== 30 && settings.appointmentDurationMin !== 60) {
    return {
      enabled: false as const,
      durationMin: null,
      slots: [] as AvailableSlotOption[],
      reason:
        "Randevu slot süresi (30/60 dakika) sistem ayarlarından henüz karara bağlanmadığı için yeni rezervasyonlar şu anda kapalıdır.",
    };
  }

  const durationMin = settings.appointmentDurationMin;
  const daysAhead = Math.min(30, Math.max(1, options.daysAhead ?? 14));
  const nowMs = options.nowMs ?? Date.now();
  const rangeEndMs = nowMs + daysAhead * 24 * 60 * 60_000;

  const [rules, blocks, activeApps] = await Promise.all([
    listAvailabilityRules(db),
    db
      .select()
      .from(blockedSlots)
      .where(and(lt(blockedSlots.startUtc, new Date(rangeEndMs)), gt(blockedSlots.endUtc, new Date(nowMs)))),
    db
      .select()
      .from(appointments)
      .where(
        and(
          inArray(appointments.status, ["confirmed", "pending", "in_progress"]),
          lt(appointments.startUtc, new Date(rangeEndMs)),
          gt(appointments.endUtc, new Date(nowMs)),
        ),
      ),
  ]);

  const ruleMap = new Map(rules.map((r) => [r.dayOfWeek, r]));
  const slots: AvailableSlotOption[] = [];

  for (let dOffset = 0; dOffset < daysAhead; dOffset++) {
    const sampleTrParts = getIstanbulParts(nowMs + dOffset * 24 * 60 * 60_000);
    const rule = ruleMap.get(sampleTrParts.dayOfWeek);
    if (!rule || !rule.isOpen || !rule.startTimeTr || !rule.endTimeTr) continue;

    const startMin = parseHmToMinutes(rule.startTimeTr);
    const endMin = parseHmToMinutes(rule.endTimeTr);
    if (startMin === null || endMin === null || endMin <= startMin) continue;

    for (let tMin = startMin; tMin + durationMin <= endMin; tMin += durationMin) {
      const hm = formatMinutesToHm(tMin);
      const hmEnd = formatMinutesToHm(tMin + durationMin);
      const startUtcMs = istanbulLocalToUtcMs(sampleTrParts.dateYmd, hm);
      const endUtcMs = startUtcMs + durationMin * 60_000;

      if (startUtcMs <= nowMs) continue;

      const isBlocked = blocks.some(
        (b) => b.startUtc.getTime() < endUtcMs && b.endUtc.getTime() > startUtcMs,
      );
      if (isBlocked) continue;

      const hasBooking = activeApps.some(
        (a) => a.startUtc.getTime() < endUtcMs && a.endUtc.getTime() > startUtcMs,
      );
      if (hasBooking) continue;

      slots.push({
        startUtcMs,
        endUtcMs,
        dateTr: sampleTrParts.dateYmd,
        dayOfWeekTr: sampleTrParts.dayOfWeek,
        timeLabelTr: `${hm} – ${hmEnd} (TSİ)`,
      });
    }
  }

  return {
    enabled: true as const,
    durationMin,
    slots,
    reason: null,
  };
}

/**
 * Müşteri randevu rezervasyonu:
 * - Sistem ayarı (`appointmentDurationMin`) tanımlı değilse reddeder
 * - Europe/Istanbul açık çalışma saatleri kuralına uygunluğu doğrular
 * - Ticket bağlandıysa sahipliğini (IDOR) doğrular
 * - `adapter.bookAppointmentAtomic()` (`BEGIN IMMEDIATE` + `appointment_slot_locks`) ile çift rezervasyonu veritabanı seviyesinde engeller
 * - Randevu alımında destek dakikası DÜŞMEZ
 */
export async function bookAppointmentForCustomer(
  db: AppDatabase,
  adapter: IDatabaseAdapter,
  params: {
    customerId: string;
    userId: string;
    ticketId?: string | null;
    startUtcMs: number;
    anydeskConsent: boolean;
    notes?: string | null;
    request?: Request;
  },
) {
  if (!params.anydeskConsent) {
    throw new Error("AnyDesk ile uzaktan bağlantı onayı verilmeden randevu oluşturulamaz.");
  }

  const settings = await getSystemSettings(db);
  if (settings.appointmentDurationMin !== 30 && settings.appointmentDurationMin !== 60) {
    throw new Error(
      "Randevu slot süresi (30/60 dk) yönetici sistem ayarlarından henüz belirlenmediği için rezervasyon oluşturulamaz.",
    );
  }
  const durationMin = settings.appointmentDurationMin;

  if (params.ticketId) {
    const [ownTicket] = await db
      .select()
      .from(supportTickets)
      .where(
        and(eq(supportTickets.id, params.ticketId), eq(supportTickets.customerId, params.customerId)),
      )
      .limit(1);
    if (!ownTicket) {
      throw new Error("Seçilen destek talebi hesabınıza ait değil.");
    }
  }

  // Çalışma günü ve saat kuralı doğrulaması (Europe/Istanbul)
  const trStart = getIstanbulParts(params.startUtcMs);
  const trEnd = getIstanbulParts(params.startUtcMs + durationMin * 60_000);
  const rules = await listAvailabilityRules(db);
  const rule = rules.find((r) => r.dayOfWeek === trStart.dayOfWeek);

  if (!rule || !rule.isOpen || !rule.startTimeTr || !rule.endTimeTr) {
    throw new Error("Seçilen gün destek randevularına açık değildir.");
  }
  const openStart = parseHmToMinutes(rule.startTimeTr)!;
  const openEnd = parseHmToMinutes(rule.endTimeTr)!;
  const endMins = trEnd.minutesFromMidnight === 0 && trEnd.dateYmd !== trStart.dateYmd ? 1440 : trEnd.minutesFromMidnight;

  if (trStart.minutesFromMidnight < openStart || endMins > openEnd) {
    throw new Error(
      `Seçilen saat (${trStart.timeHm}) bu günün açık çalışma aralığı (${rule.startTimeTr}-${rule.endTimeTr} TSİ) dışındadır.`,
    );
  }

  const res = await adapter.bookAppointmentAtomic({
    customerId: params.customerId,
    ticketId: params.ticketId ?? null,
    startUtcMs: params.startUtcMs,
    durationMin,
    anydeskConsent: true,
    notes: params.notes?.trim() || null,
  });

  if (!res.ok) {
    throw new Error(res.message);
  }

  await recordAuditLog(db, {
    actorUserId: params.userId,
    actorRole: "customer",
    action: "APPOINTMENT_BOOKED",
    targetType: "appointment",
    targetId: res.appointmentId,
    description: `${res.appointmentCode} randevusu oluşturuldu (${trStart.dateYmd} ${trStart.timeHm} TSİ, ${durationMin} dk).`,
    request: params.request,
  });

  return res;
}

export async function listCustomerAppointments(db: AppDatabase, customerId: string) {
  return db
    .select()
    .from(appointments)
    .where(eq(appointments.customerId, customerId))
    .orderBy(desc(appointments.startUtc));
}

export async function cancelAppointmentByCustomer(
  db: AppDatabase,
  params: {
    appointmentId: string;
    customerId: string;
    userId: string;
    reason?: string;
    request?: Request;
  },
) {
  const [app] = await db
    .select()
    .from(appointments)
    .where(and(eq(appointments.id, params.appointmentId), eq(appointments.customerId, params.customerId)))
    .limit(1);

  if (!app) {
    throw new Error("Randevu bulunamadı veya erişim yetkiniz yok.");
  }
  if (app.status !== "confirmed" && app.status !== "pending") {
    throw new Error("Bu randevu mevcut durumunda iptal edilemez.");
  }
  if (app.startUtc.getTime() <= Date.now()) {
    throw new Error("Başlamış veya geçmiş randevular müşteri tarafından iptal edilemez.");
  }

  const now = new Date();
  await db
    .update(appointments)
    .set({
      status: "cancelled_by_customer",
      cancellationReason: params.reason?.trim() || "Müşteri iptal talebi",
      cancelledByUserId: params.userId,
      updatedAt: now,
    })
    .where(eq(appointments.id, app.id));

  await db.delete(appointmentSlotLocks).where(eq(appointmentSlotLocks.appointmentId, app.id));

  await recordAuditLog(db, {
    actorUserId: params.userId,
    actorRole: "customer",
    action: "APPOINTMENT_CANCELLED_BY_CUSTOMER",
    targetType: "appointment",
    targetId: app.id,
    description: `${app.appointmentCode ?? app.id} müşteri tarafından iptal edildi.`,
    request: params.request,
  });
}

export async function listAppointmentsForStaff(db: AppDatabase) {
  return db
    .select({
      appointment: appointments,
      customerCode: customers.customerCode,
      customerName: users.name,
      customerEmail: users.email,
    })
    .from(appointments)
    .innerJoin(customers, eq(appointments.customerId, customers.id))
    .innerJoin(users, eq(customers.userId, users.id))
    .orderBy(desc(appointments.startUtc));
}

export async function createAppointmentByStaff(
  db: AppDatabase,
  adapter: IDatabaseAdapter,
  params: {
    customerId: string;
    ticketId?: string | null;
    startUtcMs: number;
    durationMin: 30 | 60;
    notes?: string | null;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const res = await adapter.bookAppointmentAtomic({
    customerId: params.customerId,
    ticketId: params.ticketId ?? null,
    startUtcMs: params.startUtcMs,
    durationMin: params.durationMin,
    anydeskConsent: true,
    notes: params.notes?.trim() || null,
  });
  if (!res.ok) throw new Error(res.message);

  await db
    .update(appointments)
    .set({ assignedToUserId: params.actorUserId })
    .where(eq(appointments.id, res.appointmentId));

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "STAFF_APPOINTMENT_CREATED",
    targetType: "appointment",
    targetId: res.appointmentId,
    description: `${res.appointmentCode} personel tarafından oluşturuldu (${params.durationMin} dk).`,
    request: params.request,
  });

  return res;
}

export async function updateAppointmentByStaff(
  db: AppDatabase,
  params: {
    appointmentId: string;
    status: AppointmentStatus;
    notes?: string | null;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const [app] = await db
    .select()
    .from(appointments)
    .where(eq(appointments.id, params.appointmentId))
    .limit(1);
  if (!app) throw new Error("Randevu bulunamadı.");

  await db
    .update(appointments)
    .set({
      status: params.status,
      notes: params.notes !== undefined ? params.notes?.trim() || null : app.notes,
      cancelledByUserId:
        params.status === "cancelled_by_admin" || params.status === "cancelled_by_customer"
          ? params.actorUserId
          : app.cancelledByUserId,
      updatedAt: new Date(),
    })
    .where(eq(appointments.id, app.id));

  if (
    params.status === "cancelled_by_admin" ||
    params.status === "cancelled_by_customer" ||
    params.status === "completed" ||
    params.status === "no_show"
  ) {
    await db.delete(appointmentSlotLocks).where(eq(appointmentSlotLocks.appointmentId, app.id));
  }

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "STAFF_APPOINTMENT_UPDATED",
    targetType: "appointment",
    targetId: app.id,
    description: `${app.appointmentCode ?? app.id}: ${app.status} -> ${params.status}`,
    request: params.request,
  });
}
