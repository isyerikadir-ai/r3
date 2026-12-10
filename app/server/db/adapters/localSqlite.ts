import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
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
import { buildBaseSeedStatements } from "~/server/db/baseSeed";
import * as schema from "~/server/db/schema";
import {
  getIstanbulCalendarParts,
  LOCK_GRID_STEP_MS,
  validateSlotOnServerGrid,
} from "~/server/services/appointmentGrid";
import { sha256Hex } from "~/server/services/security";

const DEFAULT_DB_PATH = resolve(process.cwd(), "data/pok.local.sqlite");
const MIGRATIONS_FOLDER = resolve(process.cwd(), "drizzle");

function seedBaseRows(sqlite: Database.Database) {
  const now = Date.now();
  for (const stmt of buildBaseSeedStatements(now)) {
    sqlite.prepare(stmt.sql).run(...stmt.params);
  }
}

/**
 * Yalnızca yerel geliştirme ve Vitest testleri için SQLite adaptörü.
 * Üretim Cloudflare Workers paketine kesinlikle dahil edilmez (Aşama 7'de `adapters/d1.ts` takılır).
 */
export class LocalSqliteAdapter implements IDatabaseAdapter {
  readonly driver = "local-sqlite" as const;
  readonly location: string;
  readonly sqlite: Database.Database;
  readonly db: IDatabaseAdapter["db"];

  constructor(customDbPath?: string) {
    const dbPath = customDbPath || process.env.POK_DB_PATH || DEFAULT_DB_PATH;
    if (dbPath !== ":memory:") {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.location = dbPath;
    this.sqlite = new Database(dbPath);
    this.sqlite.pragma("foreign_keys = ON");
    if (dbPath !== ":memory:") {
      this.sqlite.pragma("journal_mode = WAL");
    }
    this.sqlite.pragma("busy_timeout = 5000");

    const drizzleDb = drizzle(this.sqlite, { schema });
    migrate(drizzleDb, { migrationsFolder: MIGRATIONS_FOLDER });
    seedBaseRows(this.sqlite);
    this.db = drizzleDb as unknown as IDatabaseAdapter["db"];
    registerDbAdapter(this.db, this);
  }

  async executeAtomic(steps: AtomicSqlStep[], options?: AtomicExecutionOptions): Promise<void> {
    if (steps.length === 0) return;
    const tx = this.sqlite.transaction(() => {
      for (let i = 0; i < steps.length; i++) {
        if (options?.injectFailureAtStep === i) {
          throw new Error(`Enjekte edilen atomik işlem hatası (adım ${i}).`);
        }
        const step = steps[i]!;
        const info = this.sqlite.prepare(step.sql).run(...step.params);
        if (step.minChanges !== undefined && info.changes < step.minChanges) {
          throw new Error(step.conflictMessage ?? "Atomik işlem ön koşulu karşılanmadı.");
        }
      }
    });
    tx.immediate();
  }

  async assignCustomerCode(userId: string): Promise<string> {
    const tx = this.sqlite.transaction((uid: string) => {
      const existing = this.sqlite
        .prepare(`SELECT customer_code FROM customers WHERE user_id = ?`)
        .get(uid) as { customer_code: string } | undefined;

      if (existing) {
        return existing.customer_code;
      }

      const now = Date.now();
      const updatedSeq = this.sqlite
        .prepare(
          `UPDATE customer_sequences
           SET current_val = current_val + 1, updated_at = ?
           WHERE key = 'customer'
           RETURNING prefix, current_val`,
        )
        .get(now) as { prefix: string; current_val: number } | undefined;

      if (!updatedSeq) {
        throw new Error("Müşteri sıra sayacı bulunamadı.");
      }

      const customerCode = `${updatedSeq.prefix}${updatedSeq.current_val}`;
      this.sqlite
        .prepare(
          `INSERT INTO customers (id, user_id, customer_code, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(randomUUID(), uid, customerCode, now, now);

      this.sqlite
        .prepare(`UPDATE users SET account_status = 'active', updated_at = ? WHERE id = ?`)
        .run(now, uid);

      return customerCode;
    });

    return tx.immediate(userId);
  }

  async assignNextOrderCode(): Promise<string> {
    const tx = this.sqlite.transaction(() => {
      const now = Date.now();
      const year = new Date(now).getUTCFullYear();
      const updated = this.sqlite
        .prepare(
          `UPDATE customer_sequences
           SET current_val = current_val + 1, updated_at = ?
           WHERE key = 'order'
           RETURNING prefix, current_val`,
        )
        .get(now) as { prefix: string; current_val: number } | undefined;

      if (!updated) {
        throw new Error("Sipariş sıra sayacı bulunamadı.");
      }
      return `${updated.prefix}${year}-${String(updated.current_val).padStart(6, "0")}`;
    });
    return tx.immediate();
  }

  async assignNextSequenceCode(
    key: "ticket" | "inquiry" | "appointment",
    prefix: string,
  ): Promise<string> {
    const tx = this.sqlite.transaction(() => {
      const now = Date.now();
      const year = new Date(now).getUTCFullYear();
      const updated = this.sqlite
        .prepare(
          `UPDATE customer_sequences
           SET current_val = current_val + 1, updated_at = ?
           WHERE key = ?
           RETURNING current_val`,
        )
        .get(now, key) as { current_val: number } | undefined;

      if (!updated) {
        this.sqlite
          .prepare(
            `INSERT INTO customer_sequences (key, prefix, current_val, updated_at)
             VALUES (?, ?, 1, ?)`,
          )
          .run(key, prefix, now);
        return `${prefix}${year}-000001`;
      }
      return `${prefix}${year}-${String(updated.current_val).padStart(6, "0")}`;
    });
    return tx.immediate();
  }

  async bookAppointmentAtomic(
    input: BookAppointmentAtomicInput,
  ): Promise<BookAppointmentAtomicResult> {
    const tx = this.sqlite.transaction((req: BookAppointmentAtomicInput): BookAppointmentAtomicResult => {
      const now = Date.now();
      let endUtcMs = req.startUtcMs + req.durationMin * 60_000;
      let lockSlots: number[] = [];

      if (req.staffOverrideHours) {
        if (req.startUtcMs <= now) {
          return {
            ok: false,
            reason: "past_slot",
            message: "Geçmiş tarih veya saatlere randevu alınamaz.",
          };
        }
        if (req.durationMin !== 30 && req.durationMin !== 60) {
          return {
            ok: false,
            reason: "rule_unconfigured",
            message: "Randevu süresi 30 veya 60 dakika olmalıdır.",
          };
        }
        for (let t = req.startUtcMs; t < endUtcMs; t += LOCK_GRID_STEP_MS) {
          lockSlots.push(t);
        }
      } else {
        const trStart = getIstanbulCalendarParts(req.startUtcMs);
        const rule = this.sqlite
          .prepare(
            `SELECT day_of_week, is_open, start_time_tr, end_time_tr
             FROM availability_rules
             WHERE day_of_week = ?
             LIMIT 1`,
          )
          .get(trStart.dayOfWeek) as
          | {
              day_of_week: number;
              is_open: number;
              start_time_tr: string | null;
              end_time_tr: string | null;
            }
          | undefined;

        const gridCheck = validateSlotOnServerGrid({
          startUtcMs: req.startUtcMs,
          durationMin: req.durationMin,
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

      const blocked = this.sqlite
        .prepare(
          `SELECT id FROM blocked_slots
           WHERE start_utc < ? AND end_utc > ?
           LIMIT 1`,
        )
        .get(endUtcMs, req.startUtcMs) as { id: string } | undefined;

      if (blocked) {
        return {
          ok: false,
          reason: "slot_blocked",
          message: "Seçilen zaman aralığı yönetici tarafından kapatılmıştır.",
        };
      }

      const overlap = this.sqlite
        .prepare(
          `SELECT id FROM appointments
           WHERE status IN ('confirmed', 'pending', 'in_progress')
             AND start_utc < ? AND end_utc > ?
           LIMIT 1`,
        )
        .get(endUtcMs, req.startUtcMs) as { id: string } | undefined;

      if (overlap) {
        return {
          ok: false,
          reason: "slot_conflict",
          message: "Bu zaman aralığı az önce başka bir müşteri tarafından rezerve edildi.",
        };
      }

      for (const slotTs of lockSlots) {
        const lockExists = this.sqlite
          .prepare(`SELECT appointment_id FROM appointment_slot_locks WHERE slot_start_utc = ?`)
          .get(slotTs);
        if (lockExists) {
          return {
            ok: false,
            reason: "slot_conflict",
            message: "Bu zaman dilimi şu anda rezerve edilmiş durumdadır.",
          };
        }
      }

      const year = new Date(now).getUTCFullYear();
      const seq = this.sqlite
        .prepare(
          `UPDATE customer_sequences
           SET current_val = current_val + 1, updated_at = ?
           WHERE key = 'appointment'
           RETURNING current_val`,
        )
        .get(now) as { current_val: number } | undefined;
      const nextVal = seq?.current_val ?? 1;
      const appointmentCode = `RND-${year}-${String(nextVal).padStart(6, "0")}`;
      const appointmentId = randomUUID();

      this.sqlite
        .prepare(
          `INSERT INTO appointments
           (id, appointment_code, customer_id, ticket_id, start_utc, end_utc, duration_min, status, anydesk_consent, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?)`,
        )
        .run(
          appointmentId,
          appointmentCode,
          req.customerId,
          req.ticketId ?? null,
          req.startUtcMs,
          endUtcMs,
          req.durationMin,
          req.anydeskConsent ? 1 : 0,
          req.notes ?? null,
          now,
          now,
        );

      const insertLock = this.sqlite.prepare(
        `INSERT INTO appointment_slot_locks (slot_start_utc, appointment_id, created_at) VALUES (?, ?, ?)`,
      );
      for (const slotTs of lockSlots) {
        insertLock.run(slotTs, appointmentId, now);
      }

      return { ok: true, appointmentId, appointmentCode };
    });

    try {
      return tx.immediate(input);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("UNIQUE") || msg.includes("PRIMARY KEY")) {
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
    const tx = this.sqlite.transaction((req: CancelAppointmentAtomicInput): CancelAppointmentAtomicResult => {
      const now = Date.now();
      const res =
        req.notes !== undefined
          ? this.sqlite
              .prepare(
                `UPDATE appointments
                 SET status = ?,
                     cancellation_reason = COALESCE(?, cancellation_reason),
                     cancelled_by_user_id = COALESCE(?, cancelled_by_user_id),
                     notes = ?,
                     updated_at = ?
                 WHERE id = ?`,
              )
              .run(
                req.nextStatus,
                req.cancellationReason ?? null,
                req.cancelledByUserId ?? null,
                req.notes,
                now,
                req.appointmentId,
              )
          : this.sqlite
              .prepare(
                `UPDATE appointments
                 SET status = ?,
                     cancellation_reason = COALESCE(?, cancellation_reason),
                     cancelled_by_user_id = COALESCE(?, cancelled_by_user_id),
                     updated_at = ?
                 WHERE id = ?`,
              )
              .run(
                req.nextStatus,
                req.cancellationReason ?? null,
                req.cancelledByUserId ?? null,
                now,
                req.appointmentId,
              );

      if (res.changes === 0) {
        return { ok: false, message: "Randevu bulunamadı." };
      }

      this.sqlite
        .prepare(`DELETE FROM appointment_slot_locks WHERE appointment_id = ?`)
        .run(req.appointmentId);

      return { ok: true };
    });
    return tx.immediate(input);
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

    const tx = this.sqlite.transaction(
      (req: DeductSupportMinutesInput): DeductSupportMinutesResult => {
        const existingIdemp = this.sqlite
          .prepare(`SELECT id, delta_minutes FROM support_usage WHERE idempotency_key = ? LIMIT 1`)
          .get(req.idempotencyKey) as { id: string; delta_minutes: number } | undefined;

        if (existingIdemp) {
          return {
            ok: true,
            deducted: Math.abs(existingIdemp.delta_minutes),
            duplicate: true,
          };
        }

        if (req.completeSession && req.sessionId) {
          const sessRow = this.sqlite
            .prepare(
              `SELECT status, billing_settled, billed_minutes
               FROM support_sessions
               WHERE id = ?
               LIMIT 1`,
            )
            .get(req.sessionId) as
            | { status: string; billing_settled: number; billed_minutes: number }
            | undefined;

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
        const entitlements = this.sqlite
          .prepare(
            `SELECT id, total_minutes, used_minutes, valid_until_utc
             FROM support_entitlements
             WHERE customer_id = ?
               AND status = 'active'
               AND valid_from_utc <= ?
               AND (valid_until_utc IS NULL OR valid_until_utc >= ?)
             ORDER BY COALESCE(valid_until_utc, 9999999999999) ASC, valid_from_utc ASC`,
          )
          .all(req.customerId, now, now) as Array<{
          id: string;
          total_minutes: number;
          used_minutes: number;
          valid_until_utc: number | null;
        }>;

        const totalAvailable = entitlements.reduce(
          (sum, e) => sum + Math.max(0, e.total_minutes - e.used_minutes),
          0,
        );

        if (totalAvailable < req.minutesToDeduct) {
          return {
            ok: false,
            reason: "insufficient_balance",
            message: `Yetersiz destek bakiyesi (kalan: ${totalAvailable} dk, talep: ${req.minutesToDeduct} dk). Bakiye negatif olamaz.`,
          };
        }

        let remainingToDeduct = req.minutesToDeduct;
        let idx = 0;

        for (const ent of entitlements) {
          if (remainingToDeduct <= 0) break;
          const avail = Math.max(0, ent.total_minutes - ent.used_minutes);
          if (avail <= 0) continue;

          const chunk = Math.min(avail, remainingToDeduct);
          const nextUsed = ent.used_minutes + chunk;
          const nextStatus = nextUsed >= ent.total_minutes ? "exhausted" : "active";

          this.sqlite
            .prepare(
              `UPDATE support_entitlements
               SET used_minutes = ?, status = ?
               WHERE id = ? AND used_minutes = ?`,
            )
            .run(nextUsed, nextStatus, ent.id, ent.used_minutes);

          const usageKey = idx === 0 ? req.idempotencyKey : `${req.idempotencyKey}:part:${idx}`;
          this.sqlite
            .prepare(
              `INSERT INTO support_usage
               (id, entitlement_id, customer_id, session_id, idempotency_key, delta_minutes, reason_type, note, actor_user_id, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              randomUUID(),
              ent.id,
              req.customerId,
              req.sessionId ?? null,
              usageKey,
              -chunk,
              req.reasonType,
              req.note,
              req.actorUserId ?? null,
              now,
            );

          remainingToDeduct -= chunk;
          idx += 1;
        }

        if (req.sessionId) {
          if (req.completeSession) {
            const upd = this.sqlite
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
              .run(
                req.completeSession.endedAtUtcMs,
                req.completeSession.pausedTotalSec,
                req.completeSession.activeMinutes,
                req.minutesToDeduct,
                req.completeSession.resolutionSummary ?? null,
                req.sessionId,
              );
            if (upd.changes === 0) {
              throw new Error("Destek oturumu başka bir işlem tarafından zaten tamamlandı.");
            }
          } else {
            this.sqlite
              .prepare(
                `UPDATE support_sessions
                 SET billed_minutes = billed_minutes + ?, billing_settled = 1
                 WHERE id = ?`,
              )
              .run(req.minutesToDeduct, req.sessionId);
          }
        }

        if (req.completeSession?.auditLogId) {
          this.sqlite
            .prepare(
              `INSERT INTO audit_logs
               (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, ip_hash, created_at)
               VALUES (?, ?, ?, 'SUPPORT_SESSION_COMPLETED', 'support_session', ?, 'success', ?, ?, ?)`,
            )
            .run(
              req.completeSession.auditLogId,
              req.completeSession.auditActorUserId ?? null,
              req.completeSession.auditActorRole ?? "support",
              req.sessionId ?? req.customerId,
              req.completeSession.auditDescription ?? "Destek oturumu tamamlandı.",
              req.completeSession.auditIpHash ?? null,
              now,
            );
        }

        return { ok: true, deducted: req.minutesToDeduct, duplicate: false };
      },
    );

    return tx.immediate(input);
  }

  async storeEmailVerificationTokenHash(
    rawToken: string,
    userId: string,
    expiresInSeconds: number,
  ): Promise<void> {
    const tokenHash = `email-verify:${sha256Hex(rawToken)}`;
    const now = Date.now();
    const expiresAt = now + expiresInSeconds * 1000;

    this.sqlite
      .prepare(
        `INSERT INTO verification_tokens (id, identifier, value, expires_at, used_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?)`,
      )
      .run(randomUUID(), tokenHash, userId, expiresAt, now, now);
  }

  async consumeEmailVerificationTokenHash(
    rawToken: string,
  ): Promise<{ status: TokenConsumeStatus; userId?: string }> {
    const tokenHash = `email-verify:${sha256Hex(rawToken)}`;
    const tx = this.sqlite.transaction((identifier: string) => {
      const row = this.sqlite
        .prepare(
          `SELECT id, value, expires_at, used_at
           FROM verification_tokens
           WHERE identifier = ?
           LIMIT 1`,
        )
        .get(identifier) as
        | { id: string; value: string; expires_at: number; used_at: number | null }
        | undefined;

      if (!row) return { status: "not_found" as const };
      if (row.used_at !== null) return { status: "already_used" as const };
      const now = Date.now();
      if (row.expires_at < now) return { status: "expired" as const };

      const result = this.sqlite
        .prepare(
          `UPDATE verification_tokens
           SET used_at = ?, updated_at = ?
           WHERE id = ? AND used_at IS NULL`,
        )
        .run(now, now, row.id);

      if (result.changes === 0) return { status: "already_used" as const };
      return { status: "valid" as const, userId: row.value };
    });

    return tx.immediate(tokenHash);
  }

  async consumeRateLimitBucket(
    bucketKey: string,
    maxRequests: number,
    windowMs: number,
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
    const tx = this.sqlite.transaction(() => {
      const now = Date.now();
      const nextResetAt = now + windowMs;
      if (Math.random() < 0.05) {
        this.sqlite.prepare(`DELETE FROM rate_limit_buckets WHERE reset_at_ms < ?`).run(now);
      }
      const row = this.sqlite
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
        .get(bucketKey, nextResetAt, now, now, now, now) as { count: number; reset_at_ms: number };

      if (row.count > maxRequests) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((row.reset_at_ms - now) / 1000)),
        };
      }
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - row.count),
        retryAfterSeconds: 0,
      };
    });

    return tx.immediate();
  }

  async claimTurnstileTokenHash(params: {
    tokenHash: string;
    action: string;
    hostname: string | null;
    ttlMs: number;
  }): Promise<"claimed" | "already_used"> {
    const tx = this.sqlite.transaction(() => {
      const now = Date.now();
      const expiresAt = now + Math.max(1_000, params.ttlMs);
      this.sqlite.prepare(`DELETE FROM turnstile_used_tokens WHERE expires_at_ms <= ?`).run(now);
      this.sqlite
        .prepare(
          `INSERT INTO turnstile_used_tokens (token_hash, action, hostname, expires_at_ms, created_at_ms)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(params.tokenHash, params.action, params.hostname, expiresAt, now);
      return "claimed" as const;
    });

    try {
      return tx.immediate();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("UNIQUE") || msg.includes("PRIMARY KEY")) {
        return "already_used";
      }
      throw err;
    }
  }

  async releaseTurnstileTokenHash(tokenHash: string): Promise<void> {
    this.sqlite.prepare(`DELETE FROM turnstile_used_tokens WHERE token_hash = ?`).run(tokenHash);
  }

  async pruneExpiredTurnstileTokens(): Promise<number> {
    const res = this.sqlite
      .prepare(`DELETE FROM turnstile_used_tokens WHERE expires_at_ms <= ?`)
      .run(Date.now());
    return res.changes;
  }

  close(): void {
    this.sqlite.close();
  }
}
