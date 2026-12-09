import { and, asc, eq, lte, or } from "drizzle-orm";
import type { AppDatabase, IDatabaseAdapter } from "~/server/db/ports";
import { notifications } from "~/server/db/schema";
import type { IEmailProvider, OutgoingEmail } from "~/server/services/email";

export async function queueEmailNotification(
  db: AppDatabase,
  params: { eventKey: string; userId: string; email: OutgoingEmail },
) {
  const id = crypto.randomUUID();
  await db.insert(notifications).values({
    id,
    userId: params.userId,
    channel: "email",
    templateKey: params.email.templateKey,
    eventKey: params.eventKey,
    payloadJson: JSON.stringify(params.email),
    status: "queued",
    attemptCount: 0,
  }).onConflictDoNothing();
  const [row] = await db.select({ id: notifications.id }).from(notifications).where(eq(notifications.eventKey, params.eventKey)).limit(1);
  if (!row) throw new Error("Bildirim outbox kaydı oluşturulamadı.");
  return row.id;
}

function retryDelayMs(attempt: number) {
  return Math.min(6 * 60 * 60_000, 60_000 * 2 ** Math.min(8, Math.max(0, attempt - 1)));
}

/**
 * Sends only after an atomic claim. Provider I/O stays outside the database transaction.
 * A process crash after send leaves `sending` for manual inspection, avoiding an unsafe duplicate retry.
 */
export async function dispatchEmailNotification(
  db: AppDatabase,
  adapter: IDatabaseAdapter,
  provider: IEmailProvider,
  notificationId: string,
) {
  const [row] = await db.select().from(notifications).where(eq(notifications.id, notificationId)).limit(1);
  if (!row || !["queued", "failed"].includes(row.status) || (row.nextRetryAt && row.nextRetryAt > new Date())) {
    return { sent: false, skipped: true as const };
  }
  const now = new Date();
  try {
    await adapter.executeAtomic([
      { sql: `UPDATE notifications SET status = 'sending', attempt_count = attempt_count + 1, last_attempt_at = ?, next_retry_at = NULL WHERE id = ? AND status IN ('queued', 'failed') AND (next_retry_at IS NULL OR next_retry_at <= ?)`, params: [now.getTime(), row.id, now.getTime()], minChanges: 1, conflictMessage: "Bildirim başka bir işlem tarafından alındı." },
    ]);
  } catch {
    return { sent: false, skipped: true as const };
  }

  let payload: OutgoingEmail;
  try {
    payload = JSON.parse(row.payloadJson ?? "") as OutgoingEmail;
    if (!payload.to || !payload.subject || !payload.templateKey || typeof payload.text !== "string") throw new Error("invalid-payload");
  } catch {
    await db.update(notifications).set({ status: "failed", errorCode: "E_OUTBOX_PAYLOAD_INVALID" }).where(eq(notifications.id, row.id));
    return { sent: false, skipped: false as const, errorCode: "E_OUTBOX_PAYLOAD_INVALID" };
  }

  let result;
  try {
    result = await provider.send(payload);
  } catch {
    result = { sent: false, errorCode: "E_PROVIDER_THROW" };
  }
  const attempt = row.attemptCount + 1;
  await db.update(notifications).set(result.sent
    ? { status: "sent", sentAt: new Date(), errorCode: null, nextRetryAt: null }
    : { status: "failed", errorCode: result.errorCode ?? "E_PROVIDER_FAILED", nextRetryAt: new Date(Date.now() + retryDelayMs(attempt)) },
  ).where(eq(notifications.id, row.id));
  return { sent: result.sent, skipped: false as const, errorCode: result.errorCode };
}

export async function dispatchDueEmailNotifications(
  db: AppDatabase,
  adapter: IDatabaseAdapter,
  provider: IEmailProvider,
  limit = 50,
) {
  const now = new Date();
  const due = await db.select({ id: notifications.id }).from(notifications)
    .where(or(eq(notifications.status, "queued"), and(eq(notifications.status, "failed"), lte(notifications.nextRetryAt, now))))
    .orderBy(asc(notifications.createdAt)).limit(Math.max(1, Math.min(100, limit)));
  const results = [];
  for (const row of due) results.push(await dispatchEmailNotification(db, adapter, provider, row.id));
  return results;
}
