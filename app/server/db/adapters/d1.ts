import { drizzle } from "drizzle-orm/d1";
import { buildBaseSeedStatements } from "~/server/db/baseSeed";
import {
  registerDbAdapter,
  type AtomicExecutionOptions,
  type AtomicSqlStep,
  type BookAppointmentAtomicInput,
  type BookAppointmentAtomicResult,
  type CancelAppointmentAtomicInput,
  type CancelAppointmentAtomicResult,
  type DeductSupportMinutesInput,
  type DeductSupportMinutesResult,
  type IDatabaseAdapter,
  type TokenConsumeStatus,
} from "~/server/db/ports";
import * as schema from "~/server/db/schema";
import {
  getIstanbulCalendarParts,
  LOCK_GRID_STEP_MS,
  validateSlotOnServerGrid,
} from "~/server/services/appointmentGrid";
import { sha256TextHex } from "~/server/services/webCrypto";

function isUniqueConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("UNIQUE") ||
    msg.includes("PRIMARY KEY") ||
    msg.includes("SQLITE_CONSTRAINT_UNIQUE") ||
    msg.includes("SQLITE_CONSTRAINT_PRIMARYKEY")
  );
}

function isConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes("CONSTRAINT") || msg.includes("UNIQUE") || msg.includes("NOT NULL") || msg.includes("FOREIGN KEY");
}

/**
 * Cloudflare D1 (`drizzle-orm/d1`) adaptörü.
 * - `BEGIN`, `COMMIT`, `ROLLBACK` veya `BEGIN IMMEDIATE` KESİNLİKLE kullanmaz;
 *   çoklu yazma işlemlerini D1 `batch()` atomikliğiyle çalıştırır.
 * - `changes`, `RETURNING`, `UNIQUE` / `PRIMARY KEY` / `NOT NULL` kısıt sonuçlarını açıkça denetler.
 * - Worker modül genelinde kalıcı bağlantı tutmaz; her istekte `env.DB` binding ile üretilir.
 */
export class D1DatabaseAdapter implements IDatabaseAdapter {
  readonly driver = "cloudflare-d1" as const;
  readonly location: string;
  readonly d1: D1Database;
  readonly db: IDatabaseAdapter["db"];
  private seededThisRequest = false;

  constructor(d1: D1Database, location = "cloudflare-d1") {
    this.d1 = d1;
    this.location = location;
    this.db = drizzle(d1, { schema }) as unknown as IDatabaseAdapter["db"];
    registerDbAdapter(this.db, this);
  }

  async executeAtomic(steps: AtomicSqlStep[], options?: AtomicExecutionOptions): Promise<void> {
    if (steps.length === 0) return;
    await this.ensureBaseSeeded();

    const stmts: D1PreparedStatement[] = [];
    for (let i = 0; i < steps.length; i++) {
      if (options?.injectFailureAtStep === i) {
        // Testlerde atomik geri almayı D1 batch içinde tetiklemek için NOT NULL kısıtı ihlali üretilir.
        stmts.push(
          this.d1
            .prepare(
              `INSERT INTO audit_logs (id, action, target_type, target_id, outcome, created_at)
               VALUES (?, 'FAULT_INJECTION_TEST', 'test', NULL, 'failed', ?)`,
            )
            .bind(crypto.randomUUID(), Date.now()),
        );
      }
      const step = steps[i]!;
      stmts.push(this.d1.prepare(step.sql).bind(...step.params));
    }

    const results = await this.d1.batch(stmts);
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]!;
      if (step.minChanges !== undefined && (results[i]?.meta?.changes ?? 0) < step.minChanges) {
        throw new Error(step.conflictMessage ?? "Atomik işlem ön koşulu karşılanmadı.");
      }
    }
  }

  /**
   * Boş bir D1 veritabanı ilk kez kullanıldığında idempotent başlangıç verilerini
   * (`roles`, `customer_sequences`, `availability_rules`, `service_categories`) D1 `batch()` ile yükler.
   */
  async ensureBaseSeeded(): Promise<void> {
    if (this.seededThisRequest) return;
    const row = await this.d1
      .prepare(`SELECT key FROM customer_sequences WHERE key = 'appointment' LIMIT 1`)
      .first<{ key: string }>();
    if (row) {
      this.seededThisRequest = true;
      return;
    }
    const now = Date.now();
    const stmts = buildBaseSeedStatements(now).map((s) =>
      this.d1.prepare(s.sql).bind(...s.params),
    );
    await this.d1.batch(stmts);
    this.seededThisRequest = true;
  }

  async assignCustomerCode(userId: string): Promise<string> {
    await this.ensureBaseSeeded();

    const existing = await this.d1
      .prepare(`SELECT customer_code FROM customers WHERE user_id = ? LIMIT 1`)
      .bind(userId)
      .first<{ customer_code: string }>();

    if (existing) {
      await this.d1
        .prepare(`UPDATE users SET account_status = 'active', updated_at = ? WHERE id = ?`)
        .bind(Date.now(), userId)
        .run();
      return existing.customer_code;
    }

    const now = Date.now();
    const custId = crypto.randomUUID();

    try {
      const results = await this.d1.batch([
        this.d1
          .prepare(
            `UPDATE customer_sequences
             SET current_val = current_val + 1, updated_at = ?
             WHERE key = 'customer'`,
          )
          .bind(now),
        this.d1
          .prepare(
            `INSERT INTO customers (id, user_id, customer_code, created_at, updated_at)
             SELECT ?, ?, prefix || current_val, ?, ?
             FROM customer_sequences
             WHERE key = 'customer'`,
          )
          .bind(custId, userId, now, now),
        this.d1
          .prepare(`UPDATE users SET account_status = 'active', updated_at = ? WHERE id = ?`)
          .bind(now, userId),
        this.d1
          .prepare(`SELECT customer_code FROM customers WHERE user_id = ? LIMIT 1`)
          .bind(userId),
      ]);

      const insertedRows = results[1]?.meta?.changes ?? 0;
      const selected = results[3]?.results?.[0] as { customer_code?: string } | undefined;
      if (insertedRows !== 1 || !selected?.customer_code) {
        throw new Error("Müşteri numarası D1 batch içinde atanamadı.");
      }
      return selected.customer_code;
    } catch (err) {
      // Aynı userId için eşzamanlı doğrulamada UNIQUE(user_id) çakışırsa D1 batch otomatik rollback yapar;
      // mevcut kaydı okuyarak idempotent şekilde aynı numarayı döneriz.
      if (isUniqueConstraintError(err)) {
        const retryRow = await this.d1
          .prepare(`SELECT customer_code FROM customers WHERE user_id = ? LIMIT 1`)
          .bind(userId)
          .first<{ customer_code: string }>();
        if (retryRow) {
          return retryRow.customer_code;
        }
      }
      throw err;
    }
  }

  async assignNextOrderCode(): Promise<string> {
    await this.ensureBaseSeeded();
    const now = Date.now();
    const year = new Date(now).getUTCFullYear();

    const updated = await this.d1
      .prepare(
        `UPDATE customer_sequences
         SET current_val = current_val + 1, updated_at = ?
         WHERE key = 'order'
         RETURNING prefix, current_val`,
      )
      .bind(now)
      .first<{ prefix: string; current_val: number }>();

    if (!updated) {
      throw new Error("Sipariş sıra sayacı D1 üzerinde bulunamadı.");
    }
    return `${updated.prefix}${year}-${String(updated.current_val).padStart(6, "0")}`;
  }

  async assignNextSequenceCode(
    key: "ticket" | "inquiry" | "appointment",
    prefix: string,
  ): Promise<string> {
    await this.ensureBaseSeeded();
    const now = Date.now();
    const year = new Date(now).getUTCFullYear();

    const results = await this.d1.batch([
      this.d1
        .prepare(
          `INSERT OR IGNORE INTO customer_sequences (key, prefix, current_val, updated_at)
           VALUES (?, ?, 0, ?)`,
        )
        .bind(key, prefix, now),
      this.d1
        .prepare(
          `UPDATE customer_sequences
           SET current_val = current_val + 1, updated_at = ?
           WHERE key = ?
           RETURNING current_val`,
        )
        .bind(now, key),
    ]);

    const row = results[1]?.results?.[0] as { current_val?: number } | undefined;
    if (!row || typeof row.current_val !== "number") {
      throw new Error(`Sıra sayacı (${key}) güncellenemedi.`);
    }
    return `${prefix}${year}-${String(row.current_val).padStart(6, "0")}`;
  }

  async bookAppointmentAtomic(
    input: BookAppointmentAtomicInput,
  ): Promise<BookAppointmentAtomicResult> {
    await this.ensureBaseSeeded();
    const now = Date.now();

    let endUtcMs = input.startUtcMs + input.durationMin * 60_000;
    let lockSlots: number[] = [];

    if (input.staffOverrideHours) {
      if (input.startUtcMs <= now) {
        return {
          ok: false,
          reason: "past_slot",
          message: "Geçmiş tarih veya saatlere randevu alınamaz.",
        };
      }
      if (input.durationMin !== 30 && input.durationMin !== 60) {
        return {
          ok: false,
          reason: "rule_unconfigured",
          message: "Randevu süresi 30 veya 60 dakika olmalıdır.",
        };
      }
      for (let t = input.startUtcMs; t < endUtcMs; t += LOCK_GRID_STEP_MS) {
        lockSlots.push(t);
      }
    } else {
      const trStart = getIstanbulCalendarParts(input.startUtcMs);
      const rule = await this.d1
        .prepare(
          `SELECT day_of_week, is_open, start_time_tr, end_time_tr
           FROM availability_rules
           WHERE day_of_week = ?
           LIMIT 1`,
        )
        .bind(trStart.dayOfWeek)
        .first<{
          day_of_week: number;
          is_open: number;
          start_time_tr: string | null;
          end_time_tr: string | null;
        }>();

      const gridCheck = validateSlotOnServerGrid({
        startUtcMs: input.startUtcMs,
        durationMin: input.durationMin,
        rule: rule
          ? {
              dayOfWeek: rule.day_of_week,
              isOpen: Boolean(rule.is_open),
              startTimeTr: rule.start_time_tr,
              endTimeTr: rule.end_time_tr,
            }
          : null,
        nowMs: now,
      });

      if (!gridCheck.ok) {
        return gridCheck;
      }
      endUtcMs = gridCheck.endUtcMs;
      lockSlots = gridCheck.lockSlots;
    }

    const blockedPre = await this.d1
      .prepare(
        `SELECT id FROM blocked_slots WHERE start_utc < ? AND end_utc > ? LIMIT 1`,
      )
      .bind(endUtcMs, input.startUtcMs)
      .first<{ id: string }>();

    if (blockedPre) {
      return {
        ok: false,
        reason: "slot_blocked",
        message: "Seçilen zaman aralığı yönetici tarafından kapatılmıştır.",
      };
    }

    const overlapPre = await this.d1
      .prepare(
        `SELECT id FROM appointments
         WHERE status IN ('confirmed', 'pending', 'in_progress')
           AND start_utc < ? AND end_utc > ?
         LIMIT 1`,
      )
      .bind(endUtcMs, input.startUtcMs)
      .first<{ id: string }>();

    if (overlapPre) {
      return {
        ok: false,
        reason: "slot_conflict",
        message: "Bu zaman aralığı az önce başka bir müşteri tarafından rezerve edildi.",
      };
    }

    const appointmentId = crypto.randomUUID();
    const year = new Date(now).getUTCFullYear();
    const codePrefix = `RND-${year}-`;

    const stmts: D1PreparedStatement[] = [
      this.d1
        .prepare(
          `UPDATE customer_sequences
           SET current_val = current_val + 1, updated_at = ?
           WHERE key = 'appointment'`,
        )
        .bind(now),
      this.d1
        .prepare(
          `INSERT INTO appointments
           (id, appointment_code, customer_id, ticket_id, start_utc, end_utc, duration_min, status, anydesk_consent, notes, created_at, updated_at)
           SELECT
             ?,
             ? || substr('000000' || current_val, -6, 6),
             ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?
           FROM customer_sequences
           WHERE key = 'appointment'
             AND NOT EXISTS (SELECT 1 FROM blocked_slots WHERE start_utc < ? AND end_utc > ?)
             AND NOT EXISTS (
               SELECT 1 FROM appointments
               WHERE status IN ('confirmed', 'pending', 'in_progress')
                 AND start_utc < ? AND end_utc > ?
             )`,
        )
        .bind(
          appointmentId,
          codePrefix,
          input.customerId,
          input.ticketId ?? null,
          input.startUtcMs,
          endUtcMs,
          input.durationMin,
          input.anydeskConsent ? 1 : 0,
          input.notes ?? null,
          now,
          now,
          endUtcMs,
          input.startUtcMs,
          endUtcMs,
          input.startUtcMs,
        ),
      ...lockSlots.map((slotTs) =>
        this.d1
          .prepare(
            `INSERT INTO appointment_slot_locks (slot_start_utc, appointment_id, created_at)
             VALUES (?, ?, ?)`,
          )
          .bind(slotTs, appointmentId, now),
      ),
      this.d1
        .prepare(`SELECT appointment_code FROM appointments WHERE id = ? LIMIT 1`)
        .bind(appointmentId),
    ];

    try {
      const results = await this.d1.batch(stmts);
      const insertedAppChanges = results[1]?.meta?.changes ?? 0;
      const lastResult = results[results.length - 1]?.results?.[0] as
        | { appointment_code?: string }
        | undefined;

      if (insertedAppChanges !== 1 || !lastResult?.appointment_code) {
        return {
          ok: false,
          reason: "slot_conflict",
          message: "Bu zaman aralığı eşzamanlı istek nedeniyle doldu; lütfen başka bir slot seçin.",
        };
      }

      return {
        ok: true,
        appointmentId,
        appointmentCode: lastResult.appointment_code,
      };
    } catch (err) {
      if (isConstraintError(err)) {
        const blockedAfter = await this.d1
          .prepare(`SELECT id FROM blocked_slots WHERE start_utc < ? AND end_utc > ? LIMIT 1`)
          .bind(endUtcMs, input.startUtcMs)
          .first<{ id: string }>();
        if (blockedAfter) {
          return {
            ok: false,
            reason: "slot_blocked",
            message: "Seçilen zaman aralığı yönetici tarafından kapatılmıştır.",
          };
        }
        return {
          ok: false,
          reason: "slot_conflict",
          message: "Bu zaman aralığı eşzamanlı istek nedeniyle doldu; lütfen başka bir slot seçin.",
        };
      }
      throw err;
    }
  }

  async cancelAppointmentAtomic(
    input: CancelAppointmentAtomicInput,
  ): Promise<CancelAppointmentAtomicResult> {
    const now = Date.now();
    const stmts: D1PreparedStatement[] = [
      input.notes !== undefined
        ? this.d1
            .prepare(
              `UPDATE appointments
               SET status = ?,
                   cancellation_reason = COALESCE(?, cancellation_reason),
                   cancelled_by_user_id = COALESCE(?, cancelled_by_user_id),
                   notes = ?,
                   updated_at = ?
               WHERE id = ?`,
            )
            .bind(
              input.nextStatus,
              input.cancellationReason ?? null,
              input.cancelledByUserId ?? null,
              input.notes,
              now,
              input.appointmentId,
            )
        : this.d1
            .prepare(
              `UPDATE appointments
               SET status = ?,
                   cancellation_reason = COALESCE(?, cancellation_reason),
                   cancelled_by_user_id = COALESCE(?, cancelled_by_user_id),
                   updated_at = ?
               WHERE id = ?`,
            )
            .bind(
              input.nextStatus,
              input.cancellationReason ?? null,
              input.cancelledByUserId ?? null,
              now,
              input.appointmentId,
            ),
      this.d1
        .prepare(`DELETE FROM appointment_slot_locks WHERE appointment_id = ?`)
        .bind(input.appointmentId),
    ];

    const results = await this.d1.batch(stmts);
    if ((results[0]?.meta?.changes ?? 0) === 0) {
      return { ok: false, message: "Randevu bulunamadı." };
    }
    return { ok: true };
  }

  async deductSupportMinutesAtomic(
    input: DeductSupportMinutesInput,
  ): Promise<DeductSupportMinutesResult> {
    if (!Number.isInteger(input.minutesToDeduct) || input.minutesToDeduct <= 0) {
      return {
        ok: false,
        reason: "invalid_minutes",
        message: "Düşülecek dakika miktarı pozitif tam sayı olmalıdır.",
      };
    }

    const existingIdemp = await this.d1
      .prepare(`SELECT id, delta_minutes FROM support_usage WHERE idempotency_key = ? LIMIT 1`)
      .bind(input.idempotencyKey)
      .first<{ id: string; delta_minutes: number }>();

    if (existingIdemp) {
      return {
        ok: true,
        deducted: Math.abs(existingIdemp.delta_minutes),
        duplicate: true,
      };
    }

    if (input.completeSession && input.sessionId) {
      const sessRow = await this.d1
        .prepare(
          `SELECT status, billing_settled, billed_minutes
           FROM support_sessions
           WHERE id = ?
           LIMIT 1`,
        )
        .bind(input.sessionId)
        .first<{ status: string; billing_settled: number; billed_minutes: number }>();

      if (!sessRow) {
        return {
          ok: false,
          reason: "invalid_minutes",
          message: "Destek oturumu bulunamadı.",
        };
      }
      if (sessRow.status === "completed" || sessRow.billing_settled === 1) {
        return {
          ok: true,
          deducted: sessRow.billed_minutes,
          duplicate: true,
        };
      }
    }

    const now = Date.now();
    const { results: entRows } = await this.d1
      .prepare(
        `SELECT id, total_minutes, used_minutes, valid_until_utc
         FROM support_entitlements
         WHERE customer_id = ?
           AND status = 'active'
           AND valid_from_utc <= ?
           AND (valid_until_utc IS NULL OR valid_until_utc >= ?)
         ORDER BY COALESCE(valid_until_utc, 9999999999999) ASC, valid_from_utc ASC`,
      )
      .bind(input.customerId, now, now)
      .all<{
        id: string;
        total_minutes: number;
        used_minutes: number;
        valid_until_utc: number | null;
      }>();

    const totalAvailable = (entRows ?? []).reduce(
      (sum, e) => sum + Math.max(0, e.total_minutes - e.used_minutes),
      0,
    );

    if (totalAvailable < input.minutesToDeduct) {
      return {
        ok: false,
        reason: "insufficient_balance",
        message: `Yetersiz destek bakiyesi (kalan: ${totalAvailable} dk, talep: ${input.minutesToDeduct} dk). Bakiye negatif olamaz.`,
      };
    }

    let remaining = input.minutesToDeduct;
    const chunks: Array<{ entitlementId: string; chunk: number; idx: number }> = [];
    let idx = 0;

    for (const ent of entRows ?? []) {
      if (remaining <= 0) break;
      const avail = Math.max(0, ent.total_minutes - ent.used_minutes);
      if (avail <= 0) continue;
      const chunk = Math.min(avail, remaining);
      chunks.push({ entitlementId: ent.id, chunk, idx });
      remaining -= chunk;
      idx += 1;
    }

    const stmts: D1PreparedStatement[] = [];
    for (const item of chunks) {
      const usageKey =
        item.idx === 0 ? input.idempotencyKey : `${input.idempotencyKey}:part:${item.idx}`;

      const entitlementLookupExpr =
        input.completeSession && input.sessionId
          ? `(SELECT CASE WHEN s.status != 'completed' AND s.billing_settled = 0 THEN e.id END
              FROM support_sessions s
              JOIN support_entitlements e ON e.id = ?
              WHERE s.id = ? AND e.status = 'active' AND (e.used_minutes + ?) <= e.total_minutes)`
          : `(SELECT id FROM support_entitlements WHERE id = ? AND status = 'active' AND (used_minutes + ?) <= total_minutes)`;

      const entitlementLookupParams =
        input.completeSession && input.sessionId
          ? [item.entitlementId, input.sessionId, item.chunk]
          : [item.entitlementId, item.chunk];

      // Koşullu INSERT: Eşzamanlı işlem bakiyeyi tükettiyse veya oturumu tamamladıysa
      // alt sorgu NULL döner ve NOT NULL kısıtı D1 batch içindeki tüm güncellemeleri geri alır.
      stmts.push(
        this.d1
          .prepare(
            `INSERT INTO support_usage
             (id, entitlement_id, customer_id, session_id, idempotency_key, delta_minutes, reason_type, note, actor_user_id, created_at)
             VALUES (
               ?,
               ${entitlementLookupExpr},
               ?, ?, ?, ?, ?, ?, ?, ?
             )`,
          )
          .bind(
            crypto.randomUUID(),
            ...entitlementLookupParams,
            input.customerId,
            input.sessionId ?? null,
            usageKey,
            -item.chunk,
            input.reasonType,
            input.note,
            input.actorUserId ?? null,
            now,
          ),
      );

      stmts.push(
        this.d1
          .prepare(
            `UPDATE support_entitlements
             SET used_minutes = used_minutes + ?,
                 status = CASE WHEN (used_minutes + ?) >= total_minutes THEN 'exhausted' ELSE 'active' END
             WHERE id = ?`,
          )
          .bind(item.chunk, item.chunk, item.entitlementId),
      );
    }

    if (input.sessionId) {
      if (input.completeSession) {
        stmts.push(
          this.d1
            .prepare(
              `UPDATE support_sessions
               SET status = 'completed',
                   ended_at_utc = ?,
                   paused_at_utc = NULL,
                   paused_total_sec = ?,
                   active_minutes = ?,
                   billed_minutes = billed_minutes + ?,
                   billing_settled = 1,
                   resolution_summary = COALESCE(?, resolution_summary)
               WHERE id = ? AND status != 'completed' AND billing_settled = 0`,
            )
            .bind(
              input.completeSession.endedAtUtcMs,
              input.completeSession.pausedTotalSec,
              input.completeSession.activeMinutes,
              input.minutesToDeduct,
              input.completeSession.resolutionSummary ?? null,
              input.sessionId,
            ),
        );
      } else {
        stmts.push(
          this.d1
            .prepare(
              `UPDATE support_sessions
               SET billed_minutes = billed_minutes + ?, billing_settled = 1
               WHERE id = ?`,
            )
            .bind(input.minutesToDeduct, input.sessionId),
        );
      }
    }

    if (input.completeSession?.auditLogId) {
      stmts.push(
        this.d1
          .prepare(
            `INSERT INTO audit_logs
             (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, ip_hash, created_at)
             VALUES (?, ?, ?, 'SUPPORT_SESSION_COMPLETED', 'support_session', ?, 'success', ?, ?, ?)`,
          )
          .bind(
            input.completeSession.auditLogId,
            input.completeSession.auditActorUserId ?? null,
            input.completeSession.auditActorRole ?? "support",
            input.sessionId ?? input.customerId,
            input.completeSession.auditDescription ?? "Destek oturumu tamamlandı.",
            input.completeSession.auditIpHash ?? null,
            now,
          ),
      );
    }

    try {
      await this.d1.batch(stmts);
      return { ok: true, deducted: input.minutesToDeduct, duplicate: false };
    } catch (err) {
      const retryIdemp = await this.d1
        .prepare(`SELECT id, delta_minutes FROM support_usage WHERE idempotency_key = ? LIMIT 1`)
        .bind(input.idempotencyKey)
        .first<{ id: string; delta_minutes: number }>();

      if (retryIdemp) {
        return {
          ok: true,
          deducted: Math.abs(retryIdemp.delta_minutes),
          duplicate: true,
        };
      }

      if (isConstraintError(err)) {
        return {
          ok: false,
          reason: "insufficient_balance",
          message: "Eşzamanlı işlem nedeniyle destek bakiyesi yetersiz; bakiye negatif olamaz.",
        };
      }
      throw err;
    }
  }

  async storeEmailVerificationTokenHash(
    rawToken: string,
    userId: string,
    expiresInSeconds: number,
  ): Promise<void> {
    const hash = await sha256TextHex(rawToken);
    const tokenHash = `email-verify:${hash}`;
    const now = Date.now();
    const expiresAt = now + expiresInSeconds * 1000;

    await this.d1
      .prepare(
        `INSERT INTO verification_tokens (id, identifier, value, expires_at, used_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?)`,
      )
      .bind(crypto.randomUUID(), tokenHash, userId, expiresAt, now, now)
      .run();
  }

  async consumeEmailVerificationTokenHash(
    rawToken: string,
  ): Promise<{ status: TokenConsumeStatus; userId?: string }> {
    const hash = await sha256TextHex(rawToken);
    const tokenHash = `email-verify:${hash}`;

    const row = await this.d1
      .prepare(
        `SELECT id, value, expires_at, used_at
         FROM verification_tokens
         WHERE identifier = ?
         LIMIT 1`,
      )
      .bind(tokenHash)
      .first<{ id: string; value: string; expires_at: number; used_at: number | null }>();

    if (!row) return { status: "not_found" };
    if (row.used_at !== null) return { status: "already_used" };

    const now = Date.now();
    if (row.expires_at < now) return { status: "expired" };

    const updateRes = await this.d1
      .prepare(
        `UPDATE verification_tokens
         SET used_at = ?, updated_at = ?
         WHERE id = ? AND used_at IS NULL`,
      )
      .bind(now, now, row.id)
      .run();

    if ((updateRes.meta?.changes ?? 0) === 0) {
      return { status: "already_used" };
    }
    return { status: "valid", userId: row.value };
  }

  async consumeRateLimitBucket(
    bucketKey: string,
    maxRequests: number,
    windowMs: number,
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
    const now = Date.now();
    const nextResetAt = now + windowMs;
    const upsertStmt = this.d1
      .prepare(
        `INSERT INTO rate_limit_buckets (bucket_key, count, reset_at_ms, updated_at_ms)
         VALUES (?, 1, ?, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET
           count = CASE
             WHEN rate_limit_buckets.reset_at_ms <= ? THEN 1
             ELSE rate_limit_buckets.count + 1
           END,
           reset_at_ms = CASE
             WHEN rate_limit_buckets.reset_at_ms <= ? THEN excluded.reset_at_ms
             ELSE rate_limit_buckets.reset_at_ms
           END,
           updated_at_ms = ?
         RETURNING count, reset_at_ms`,
      )
      .bind(bucketKey, nextResetAt, now, now, now, now);

    // Eski kova kayıtlarının süresiz büyümesini önlemek için periyodik TTL temizliği yapılır.
    if (Math.random() < 0.05) {
      const results = await this.d1.batch([
        this.d1.prepare(`DELETE FROM rate_limit_buckets WHERE reset_at_ms < ?`).bind(now),
        upsertStmt,
      ]);
      const row = results[1]?.results?.[0] as { count: number; reset_at_ms: number } | undefined;
      const count = row?.count ?? 1;
      const resetAt = row?.reset_at_ms ?? nextResetAt;
      if (count > maxRequests) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
        };
      }
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - count),
        retryAfterSeconds: 0,
      };
    }

    const row = await upsertStmt.first<{ count: number; reset_at_ms: number }>();
    const count = row?.count ?? 1;
    const resetAt = row?.reset_at_ms ?? nextResetAt;
    if (count > maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
      };
    }
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds: 0,
    };
  }

  async claimTurnstileTokenHash(params: {
    tokenHash: string;
    action: string;
    hostname: string | null;
    ttlMs: number;
  }): Promise<"claimed" | "already_used"> {
    const now = Date.now();
    const expiresAt = now + Math.max(1_000, params.ttlMs);

    try {
      await this.d1.batch([
        this.d1.prepare(`DELETE FROM turnstile_used_tokens WHERE expires_at_ms <= ?`).bind(now),
        this.d1
          .prepare(
            `INSERT INTO turnstile_used_tokens (token_hash, action, hostname, expires_at_ms, created_at_ms)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .bind(params.tokenHash, params.action, params.hostname, expiresAt, now),
      ]);
      return "claimed";
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return "already_used";
      }
      throw err;
    }
  }

  async releaseTurnstileTokenHash(tokenHash: string): Promise<void> {
    await this.d1
      .prepare(`DELETE FROM turnstile_used_tokens WHERE token_hash = ?`)
      .bind(tokenHash)
      .run();
  }

  async pruneExpiredTurnstileTokens(): Promise<number> {
    const res = await this.d1
      .prepare(`DELETE FROM turnstile_used_tokens WHERE expires_at_ms <= ?`)
      .bind(Date.now())
      .run();
    return res.meta?.changes ?? 0;
  }

  close(): void {
    // D1 binding Workers çalışma zamanı tarafından yönetilir; kapatılacak yerel dosya tanıtıcısı yoktur.
  }
}
