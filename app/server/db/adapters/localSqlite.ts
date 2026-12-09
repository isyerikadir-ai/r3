import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type { IDatabaseAdapter, TokenConsumeStatus } from "~/server/db/ports";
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
