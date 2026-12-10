import { and, asc, eq, inArray, isNull, lte, or } from "drizzle-orm";
import type { AppDatabase, AtomicSqlStep } from "~/server/db/ports";
import { notifications, users } from "~/server/db/schema";

export type NotificationChannel = "email" | "internal_panel";

export interface OutboxNotificationInput {
  id?: string;
  userId?: string | null;
  channel: NotificationChannel;
  templateKey: string;
  eventKey: string;
  payload?: Record<string, unknown>;
  nowMs?: number;
}

export interface INotificationDeliveryProvider {
  send(params: {
    notificationId: string;
    userId: string | null;
    recipientEmail: string | null;
    channel: string;
    templateKey: string;
    payload: Record<string, unknown>;
  }): Promise<{ ok: true } | { ok: false; errorCode: string }>;
}

export const MAX_NOTIFICATION_ATTEMPTS = 5;

/**
 * İş akışı transaction'ı içinde kullanılmak üzere idempotent outbox bildirimi SQL adımı üretir.
 * Aynı `eventKey` için ikinci kez kayıt oluşturmaz (`uq_notifications_event_key`).
 */
export function buildOutboxNotificationStep(input: OutboxNotificationInput): AtomicSqlStep {
  const now = input.nowMs ?? Date.now();
  return {
    sql: `INSERT OR IGNORE INTO notifications
          (id, user_id, channel, template_key, event_key, payload_json, status, error_code, attempt_count, next_retry_at, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, 0, ?, ?)`,
    params: [
      input.id ?? crypto.randomUUID(),
      input.userId ?? null,
      input.channel,
      input.templateKey,
      input.eventKey,
      input.payload ? JSON.stringify(input.payload) : null,
      now,
      now,
    ],
  };
}

export function computeRetryBackoffMs(attemptCount: number): number {
  const clamped = Math.min(Math.max(attemptCount, 1), 6);
  return Math.pow(2, clamped - 1) * 60_000;
}

function sanitizeErrorCode(err: unknown): string {
  if (err instanceof Error) {
    const code = (err as { code?: string }).code;
    if (typeof code === "string" && /^[A-Z0-9_]{2,40}$/.test(code)) {
      return code;
    }
  }
  return "E_NOTIFICATION_DISPATCH_FAILED";
}

/**
 * Veritabanı transaction'ı açık tutmadan bekleyen ve yeniden denenebilir bildirimleri
 * dış sağlayıcı üzerinden gönderir. Sağlayıcı hata verse bile ana iş kaydını bozmaz.
 */
export async function dispatchPendingNotifications(
  db: AppDatabase,
  provider: INotificationDeliveryProvider,
  options: { limit?: number; nowMs?: number } = {},
): Promise<{ attempted: number; sent: number; scheduledRetry: number; failed: number }> {
  const nowMs = options.nowMs ?? Date.now();
  const batchSize = Math.min(Math.max(options.limit ?? 25, 1), 100);

  const candidates = await db
    .select({
      notification: notifications,
      recipientEmail: users.email,
    })
    .from(notifications)
    .leftJoin(users, eq(notifications.userId, users.id))
    .where(
      and(
        inArray(notifications.status, ["pending", "retry_scheduled"]),
        or(isNull(notifications.nextRetryAt), lte(notifications.nextRetryAt, new Date(nowMs))),
      ),
    )
    .orderBy(asc(notifications.createdAt))
    .limit(batchSize);

  let attempted = 0;
  let sent = 0;
  let scheduledRetry = 0;
  let failed = 0;

  for (const row of candidates) {
    const notif = row.notification;
    if (notif.attemptCount >= MAX_NOTIFICATION_ATTEMPTS) {
      await db
        .update(notifications)
        .set({ status: "failed", errorCode: notif.errorCode ?? "E_MAX_RETRIES_EXCEEDED" })
        .where(eq(notifications.id, notif.id));
      failed += 1;
      continue;
    }

    // Eşzamanlı işçilerin aynı bildirimi iki kez göndermemesi için koşullu sahiplenme
    const claimed = await db
      .update(notifications)
      .set({
        status: "sending",
        lastAttemptAt: new Date(nowMs),
      })
      .where(and(eq(notifications.id, notif.id), inArray(notifications.status, ["pending", "retry_scheduled"])))
      .returning({ id: notifications.id });

    if (claimed.length === 0) {
      continue;
    }

    attempted += 1;
    let payload: Record<string, unknown> = {};
    if (notif.payloadJson) {
      try {
        const parsed = JSON.parse(notif.payloadJson);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          payload = parsed as Record<string, unknown>;
        }
      } catch {
        payload = {};
      }
    }

    let sendRes: { ok: true } | { ok: false; errorCode: string };
    try {
      sendRes = await provider.send({
        notificationId: notif.id,
        userId: notif.userId,
        recipientEmail: row.recipientEmail ?? null,
        channel: notif.channel,
        templateKey: notif.templateKey,
        payload,
      });
    } catch (err) {
      sendRes = { ok: false, errorCode: sanitizeErrorCode(err) };
    }

    const nextAttempts = notif.attemptCount + 1;
    if (sendRes.ok) {
      await db
        .update(notifications)
        .set({
          status: "sent",
          errorCode: null,
          attemptCount: nextAttempts,
          sentAt: new Date(nowMs),
          nextRetryAt: null,
        })
        .where(eq(notifications.id, notif.id));
      sent += 1;
    } else if (nextAttempts >= MAX_NOTIFICATION_ATTEMPTS) {
      await db
        .update(notifications)
        .set({
          status: "failed",
          errorCode: sendRes.errorCode.slice(0, 64),
          attemptCount: nextAttempts,
          nextRetryAt: null,
        })
        .where(eq(notifications.id, notif.id));
      failed += 1;
    } else {
      await db
        .update(notifications)
        .set({
          status: "retry_scheduled",
          errorCode: sendRes.errorCode.slice(0, 64),
          attemptCount: nextAttempts,
          nextRetryAt: new Date(nowMs + computeRetryBackoffMs(nextAttempts)),
        })
        .where(eq(notifications.id, notif.id));
      scheduledRetry += 1;
    }
  }

  return { attempted, sent, scheduledRetry, failed };
}

export async function retryNotificationByAdmin(db: AppDatabase, notificationId: string) {
  const [existing] = await db
    .select()
    .from(notifications)
    .where(eq(notifications.id, notificationId))
    .limit(1);

  if (!existing) {
    throw new Error("Bildirim kaydı bulunamadı.");
  }
  if (existing.status === "sent") {
    return existing;
  }

  const now = new Date();
  await db
    .update(notifications)
    .set({
      status: "retry_scheduled",
      nextRetryAt: now,
      attemptCount: existing.attemptCount >= MAX_NOTIFICATION_ATTEMPTS ? 0 : existing.attemptCount,
    })
    .where(eq(notifications.id, existing.id));

  return existing;
}
