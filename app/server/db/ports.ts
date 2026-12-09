import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import type * as schema from "./schema";

/**
 * Hem `drizzle-orm/better-sqlite3` (yerel) hem de gelecekteki `drizzle-orm/d1` (Cloudflare)
 * sürücülerinin ortak taban tipi. İş mantığı ve repository katmanı yalnızca bu tipi kullanır.
 */
export type AppDatabase = BaseSQLiteDatabase<"sync" | "async", unknown, typeof schema>;

export type TokenConsumeStatus = "valid" | "already_used" | "expired" | "not_found";

export interface IDatabaseAdapter {
  readonly db: AppDatabase;
  readonly driver: "local-sqlite" | "cloudflare-d1";
  readonly location: string;
  assignCustomerCode(userId: string): Promise<string>;
  assignNextOrderCode(): Promise<string>;
  storeEmailVerificationTokenHash(
    rawToken: string,
    userId: string,
    expiresInSeconds: number,
  ): Promise<void>;
  consumeEmailVerificationTokenHash(
    rawToken: string,
  ): Promise<{ status: TokenConsumeStatus; userId?: string }>;
  close(): void;
}
