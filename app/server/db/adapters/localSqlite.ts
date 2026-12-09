import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type {
  BookAppointmentAtomicInput,
  BookAppointmentAtomicResult,
  DeductSupportMinutesInput,
  DeductSupportMinutesResult,
  IDatabaseAdapter,
  TokenConsumeStatus,
} from "~/server/db/ports";
import * as schema from "~/server/db/schema";
import { sha256Hex } from "~/server/services/security";

const DEFAULT_DB_PATH = resolve(process.cwd(), "data/pok.local.sqlite");
const MIGRATIONS_FOLDER = resolve(process.cwd(), "drizzle");

function seedBaseRows(sqlite: Database.Database) {
  const now = Date.now();
  const insertRole = sqlite.prepare(`
    INSERT OR IGNORE INTO roles (id, code, name, description, permissions_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertRole.run(
    "role-customer",
    "customer",
    "Müşteri",
    "Varsayılan müşteri hesabı rolü",
    JSON.stringify(["view_own_profile", "manage_own_tickets", "manage_own_appointments"]),
    now,
  );
  insertRole.run(
    "role-support",
    "support",
    "Destek Personeli",
    "Gelecek destek ekibi rolü (fiyat/ayar/rol değiştirme yetkisi yoktur)",
    JSON.stringify([
      "view_own_profile",
      "view_customers",
      "manage_tickets",
      "manage_appointments",
      "view_audit_logs_limited",
    ]),
    now,
  );
  insertRole.run(
    "role-admin",
    "admin",
    "Yönetici",
    "Tam yetkili platform yöneticisi",
    JSON.stringify([
      "view_own_profile",
      "view_customers",
      "manage_customers",
      "manage_tickets",
      "manage_appointments",
      "manage_package_prices",
      "manage_projects",
      "change_roles",
      "manage_settings",
      "view_audit_logs",
    ]),
    now,
  );

  sqlite
    .prepare(
      `INSERT OR IGNORE INTO customer_sequences (key, prefix, current_val, updated_at)
       VALUES ('customer', 'M-', 100000, ?)`,
    )
    .run(now);
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO customer_sequences (key, prefix, current_val, updated_at)
       VALUES ('order', 'ORD-', 0, ?)`,
    )
    .run(now);
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO customer_sequences (key, prefix, current_val, updated_at)
       VALUES ('ticket', 'T-', 0, ?)`,
    )
    .run(now);
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO customer_sequences (key, prefix, current_val, updated_at)
       VALUES ('inquiry', 'INQ-', 0, ?)`,
    )
    .run(now);
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO customer_sequences (key, prefix, current_val, updated_at)
       VALUES ('appointment', 'RND-', 0, ?)`,
    )
    .run(now);

  // Çalışma saatleri başlangıç kuralları:
  // Çarşamba (3), Perşembe (4), Cuma (5): 21:00–22:00 açık.
  // Pazartesi (1), Salı (2), Cumartesi (6), Pazar (0): henüz kesinleştirilmedi (kapalı).
  const insertRule = sqlite.prepare(`
    INSERT OR IGNORE INTO availability_rules (id, day_of_week, is_open, start_time_tr, end_time_tr, slot_duration_min, updated_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `);
  const defaultDays: Array<{ dow: number; open: number; start: string | null; end: string | null }> = [
    { dow: 0, open: 0, start: null, end: null },
    { dow: 1, open: 0, start: null, end: null },
    { dow: 2, open: 0, start: null, end: null },
    { dow: 3, open: 1, start: "21:00", end: "22:00" },
    { dow: 4, open: 1, start: "21:00", end: "22:00" },
    { dow: 5, open: 1, start: "21:00", end: "22:00" },
    { dow: 6, open: 0, start: null, end: null },
  ];
  for (const d of defaultDays) {
    insertRule.run(`rule-dow-${d.dow}`, d.dow, d.open, d.start, d.end, now);
  }

  const insertCategory = sqlite.prepare(`
    INSERT OR IGNORE INTO service_categories (id, slug, name, description, sort_order, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
  `);
  insertCategory.run(
    "cat-web-design",
    "web_design",
    "Web Tasarımı",
    "Kişiye ve kuruma özel web sitesi tasarımı",
    1,
    now,
    now,
  );
  insertCategory.run(
    "cat-setup",
    "setup",
    "Kurulum ve Yapılandırma",
    "Alan adı, hosting, DNS, SSL ve kurumsal e-posta kurulumu",
    2,
    now,
    now,
  );
  insertCategory.run(
    "cat-support-monthly",
    "support_monthly",
    "Aylık Teknik Destek",
    "Aylık 120 dakika AnyDesk uzaktan teknik destek",
    3,
    now,
    now,
  );
  insertCategory.run(
    "cat-support-extra",
    "support_extra",
    "Ek Destek",
    "Ek 30 / 60 dakika uzaktan destek hizmetleri",
    4,
    now,
    now,
  );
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
      if (req.startUtcMs <= now) {
        return {
          ok: false,
          reason: "past_slot",
          message: "Geçmiş tarih veya saatlere randevu alınamaz.",
        };
      }

      const endUtcMs = req.startUtcMs + req.durationMin * 60_000;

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

      const lockStepMs = 30 * 60_000;
      const lockSlots: number[] = [];
      for (let t = req.startUtcMs; t < endUtcMs; t += lockStepMs) {
        lockSlots.push(t);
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
          this.sqlite
            .prepare(
              `UPDATE support_sessions
               SET billed_minutes = billed_minutes + ?, billing_settled = 1
               WHERE id = ?`,
            )
            .run(req.minutesToDeduct, req.sessionId);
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

  close(): void {
    this.sqlite.close();
  }
}
