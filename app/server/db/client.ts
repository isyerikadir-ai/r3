import { LocalSqliteAdapter } from "./adapters/localSqlite";
import type { AppDatabase, IDatabaseAdapter } from "./ports";

export type { AppDatabase, IDatabaseAdapter } from "./ports";

export interface DatabaseBundle {
  adapter: IDatabaseAdapter;
  db: AppDatabase;
  dbPath: string;
}

let singletonAdapter: LocalSqliteAdapter | null = null;

/**
 * Verilen SQLite yoluyla kalıcı veritabanı adaptörü oluşturur.
 */
export function createDatabaseBundle(customDbPath?: string): DatabaseBundle {
  const adapter = new LocalSqliteAdapter(customDbPath);
  return {
    adapter,
    db: adapter.db,
    dbPath: adapter.location,
  };
}

/**
 * Aktif ortamın veritabanı adaptörünü döner.
 * İş mantığı ve rotalar `better-sqlite3` yerine yalnızca `adapter` / `db` arayüzlerini kullanır.
 */
export function getLocalDatabase(): DatabaseBundle {
  if (!singletonAdapter) {
    singletonAdapter = new LocalSqliteAdapter();
  }
  return {
    adapter: singletonAdapter,
    db: singletonAdapter.db,
    dbPath: singletonAdapter.location,
  };
}

export function resetLocalDatabaseForTests() {
  if (singletonAdapter) {
    singletonAdapter.close();
    singletonAdapter = null;
  }
}
