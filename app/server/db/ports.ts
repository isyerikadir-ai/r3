import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import type * as schema from "./schema";

/**
 * Hem `drizzle-orm/better-sqlite3` (yerel) hem de gelecekteki `drizzle-orm/d1` (Cloudflare)
 * sürücülerinin ortak taban tipi. İş mantığı ve repository katmanı yalnızca bu tipi kullanır.
 */
export type AppDatabase = BaseSQLiteDatabase<"sync" | "async", unknown, typeof schema>;

export type TokenConsumeStatus = "valid" | "already_used" | "expired" | "not_found";

export interface BookAppointmentAtomicInput {
  customerId: string;
  ticketId?: string | null;
  startUtcMs: number;
  durationMin: number;
  anydeskConsent: boolean;
  notes?: string | null;
  staffOverrideHours?: boolean;
}

export type BookAppointmentAtomicResult =
  | { ok: true; appointmentId: string; appointmentCode: string }
  | {
      ok: false;
      reason: "slot_conflict" | "slot_blocked" | "past_slot" | "outside_hours" | "rule_unconfigured";
      message: string;
    };

export interface CancelAppointmentAtomicInput {
  appointmentId: string;
  nextStatus: "cancelled_by_customer" | "cancelled_by_admin" | "no_show" | "completed";
  cancellationReason?: string | null;
  cancelledByUserId?: string | null;
  notes?: string | null;
}

export type CancelAppointmentAtomicResult =
  | { ok: true }
  | { ok: false; message: string };

export interface AtomicSqlStep {
  sql: string;
  params: unknown[];
  /** En az değişmesi beklenen satır sayısı (SQLite içinde kontrol edilir; D1'de SQL kısıtıyla birlikte kullanılır). */
  minChanges?: number;
  conflictMessage?: string;
}

export interface AtomicExecutionOptions {
  /** Yalnızca testlerde kasıtlı hata enjeksiyonu ile atomik geri almayı doğrulamak için kullanılır. */
  injectFailureAtStep?: number;
}

export interface CompleteSessionSettlementInput {
  endedAtUtcMs: number;
  pausedTotalSec: number;
  activeMinutes: number;
  resolutionSummary?: string | null;
  auditLogId?: string;
  auditActorUserId?: string | null;
  auditActorRole?: string | null;
  auditDescription?: string;
  auditIpHash?: string | null;
}

export interface DeductSupportMinutesInput {
  customerId: string;
  sessionId?: string | null;
  minutesToDeduct: number;
  idempotencyKey: string;
  reasonType: string;
  note: string;
  actorUserId?: string | null;
  completeSession?: CompleteSessionSettlementInput;
}

export type DeductSupportMinutesResult =
  | { ok: true; deducted: number; duplicate: boolean }
  | { ok: false; reason: "insufficient_balance" | "invalid_minutes"; message: string };

export interface IDatabaseAdapter {
  readonly db: AppDatabase;
  readonly driver: "local-sqlite" | "cloudflare-d1";
  readonly location: string;
  executeAtomic(steps: AtomicSqlStep[], options?: AtomicExecutionOptions): Promise<void>;
  assignCustomerCode(userId: string): Promise<string>;
  assignNextOrderCode(): Promise<string>;
  assignNextSequenceCode(key: "ticket" | "inquiry" | "appointment", prefix: string): Promise<string>;
  bookAppointmentAtomic(input: BookAppointmentAtomicInput): Promise<BookAppointmentAtomicResult>;
  cancelAppointmentAtomic(input: CancelAppointmentAtomicInput): Promise<CancelAppointmentAtomicResult>;
  deductSupportMinutesAtomic(input: DeductSupportMinutesInput): Promise<DeductSupportMinutesResult>;
  storeEmailVerificationTokenHash(
    rawToken: string,
    userId: string,
    expiresInSeconds: number,
  ): Promise<void>;
  consumeEmailVerificationTokenHash(
    rawToken: string,
  ): Promise<{ status: TokenConsumeStatus; userId?: string }>;
  consumeRateLimitBucket(
    bucketKey: string,
    maxRequests: number,
    windowMs: number,
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }>;
  claimTurnstileTokenHash(params: {
    tokenHash: string;
    action: string;
    hostname: string | null;
    ttlMs: number;
  }): Promise<"claimed" | "already_used">;
  releaseTurnstileTokenHash(tokenHash: string): Promise<void>;
  pruneExpiredTurnstileTokens(): Promise<number>;
  close(): void;
}

const DB_ADAPTER_REGISTRY = new WeakMap<object, IDatabaseAdapter>();

export function registerDbAdapter(db: AppDatabase, adapter: IDatabaseAdapter): void {
  DB_ADAPTER_REGISTRY.set(db as object, adapter);
}

export function getRegisteredDbAdapter(db: AppDatabase): IDatabaseAdapter | undefined {
  return DB_ADAPTER_REGISTRY.get(db as object);
}
