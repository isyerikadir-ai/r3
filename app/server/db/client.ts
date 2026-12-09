import { getRegisteredDbAdapter, type AppDatabase, type IDatabaseAdapter } from "./ports";
import {
  createNodeLocalDatabaseBundle,
  getNodeLocalDatabase,
  resetNodeLocalDatabaseForTests,
} from "~/server/runtime/localFallback";
import { getActiveRequestRuntime } from "~/server/runtime/requestContext";

export type {
  AppDatabase,
  AtomicExecutionOptions,
  AtomicSqlStep,
  IDatabaseAdapter,
} from "./ports";

export interface DatabaseBundle {
  adapter: IDatabaseAdapter;
  db: AppDatabase;
  dbPath: string;
}

/**
 * Verilen SQLite yoluyla yerel kalıcı veritabanı adaptörü oluşturur (yalnızca Node testleri ve CLI için).
 */
export function createDatabaseBundle(customDbPath?: string): DatabaseBundle {
  return createNodeLocalDatabaseBundle(customDbPath);
}

/**
 * Aktif ortamın veritabanı adaptörünü döner:
 * - Cloudflare Workers isteği içindeyse `env.DB` ile oluşturulmuş `D1DatabaseAdapter`
 * - Yerel Node/Vitest ortamındaysa `LocalSqliteAdapter`
 */
export function getLocalDatabase(): DatabaseBundle {
  const activeRuntime = getActiveRequestRuntime();
  if (activeRuntime) {
    return {
      adapter: activeRuntime.adapter,
      db: activeRuntime.adapter.db,
      dbPath: activeRuntime.adapter.location,
    };
  }
  return getNodeLocalDatabase();
}

export function resetLocalDatabaseForTests() {
  resetNodeLocalDatabaseForTests();
}

export function getAdapterForDb(db: AppDatabase, explicitAdapter?: IDatabaseAdapter): IDatabaseAdapter {
  return explicitAdapter ?? getRegisteredDbAdapter(db) ?? getLocalDatabase().adapter;
}
