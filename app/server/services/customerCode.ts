import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { sha256Hex } from "./security";

/**
 * E-posta doğrulaması tamamlandıktan sonra atomik olarak benzersiz müşteri numarası (ör. M-100001) atar.
 * SQLite IMMEDIATE transaction kullanarak eşzamanlı iki doğrulamanın aynı numarayı almasını önler.
 * Aşama 7'de Cloudflare D1 `env.DB.batch([...])` atomik sırasına eşlenecektir.
 */
export function assignCustomerCodeAtomic(sqlite: Database.Database, userId: string): string {
  const tx = sqlite.transaction((uid: string) => {
    const existing = sqlite
      .prepare(`SELECT customer_code FROM customers WHERE user_id = ?`)
      .get(uid) as { customer_code: string } | undefined;

    if (existing) {
      return existing.customer_code;
    }

    const now = Date.now();
    const updatedSeq = sqlite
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
    sqlite
      .prepare(
        `INSERT INTO customers (id, user_id, customer_code, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(randomUUID(), uid, customerCode, now, now);

    sqlite
      .prepare(`UPDATE users SET account_status = 'active', updated_at = ? WHERE id = ?`)
      .run(now, uid);

    return customerCode;
  });

  return tx.immediate(userId);
}

/**
 * E-posta doğrulama tokenının SHA-256 hash'ini tek kullanımlık takip için veritabanına kaydeder.
 * Açık token kesinlikle veritabanına yazılmaz.
 */
export function storeEmailVerificationTokenHash(
  sqlite: Database.Database,
  rawToken: string,
  userId: string,
  expiresInSeconds: number,
): void {
  const tokenHash = `email-verify:${sha256Hex(rawToken)}`;
  const now = Date.now();
  const expiresAt = now + expiresInSeconds * 1000;

  sqlite
    .prepare(
      `INSERT INTO verification_tokens (id, identifier, value, expires_at, used_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?)`,
    )
    .run(randomUUID(), tokenHash, userId, expiresAt, now, now);
}

export type TokenConsumeStatus = "valid" | "already_used" | "expired" | "not_found";

/**
 * Verilen e-posta doğrulama tokenının hash'ini kontrol eder ve atomik olarak tüketir.
 */
export function consumeEmailVerificationTokenHash(
  sqlite: Database.Database,
  rawToken: string,
): { status: TokenConsumeStatus; userId?: string } {
  const tokenHash = `email-verify:${sha256Hex(rawToken)}`;
  const tx = sqlite.transaction((identifier: string) => {
    const row = sqlite
      .prepare(
        `SELECT id, value, expires_at, used_at
         FROM verification_tokens
         WHERE identifier = ?
         LIMIT 1`,
      )
      .get(identifier) as
      | { id: string; value: string; expires_at: number; used_at: number | null }
      | undefined;

    if (!row) {
      return { status: "not_found" as const };
    }
    if (row.used_at !== null) {
      return { status: "already_used" as const };
    }
    const now = Date.now();
    if (row.expires_at < now) {
      return { status: "expired" as const };
    }

    const result = sqlite
      .prepare(
        `UPDATE verification_tokens
         SET used_at = ?, updated_at = ?
         WHERE id = ? AND used_at IS NULL`,
      )
      .run(now, now, row.id);

    if (result.changes === 0) {
      return { status: "already_used" as const };
    }

    return { status: "valid" as const, userId: row.value };
  });

  return tx.immediate(tokenHash);
}
