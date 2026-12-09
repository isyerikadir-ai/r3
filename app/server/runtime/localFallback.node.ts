import { LocalSqliteAdapter } from "~/server/db/adapters/localSqlite";
import type { AppDatabase, IDatabaseAdapter } from "~/server/db/ports";
import { getLocalEmailProvider } from "~/server/services/localEmail.node";
import type { IEmailProvider } from "~/server/services/email";
import { InMemoryPrivateStorageAdapter, type IPrivateStorage } from "~/server/services/privateFiles";

let singletonAdapter: LocalSqliteAdapter | null = null;
let singletonStorage: InMemoryPrivateStorageAdapter | null = null;

export function createNodeLocalDatabaseBundle(customDbPath?: string): {
  adapter: IDatabaseAdapter;
  db: AppDatabase;
  dbPath: string;
} {
  const adapter = new LocalSqliteAdapter(customDbPath);
  return {
    adapter,
    db: adapter.db,
    dbPath: adapter.location,
  };
}

export function getNodeLocalDatabase(): {
  adapter: IDatabaseAdapter;
  db: AppDatabase;
  dbPath: string;
} {
  if (!singletonAdapter) {
    singletonAdapter = new LocalSqliteAdapter();
  }
  return {
    adapter: singletonAdapter,
    db: singletonAdapter.db,
    dbPath: singletonAdapter.location,
  };
}

export function resetNodeLocalDatabaseForTests(): void {
  if (singletonAdapter) {
    singletonAdapter.close();
    singletonAdapter = null;
  }
  if (singletonStorage) {
    singletonStorage.clear();
  }
}

export function getNodeLocalEmailProvider(): IEmailProvider {
  return getLocalEmailProvider();
}

export function getNodeLocalStorage(): IPrivateStorage {
  if (!singletonStorage) {
    singletonStorage = new InMemoryPrivateStorageAdapter();
  }
  return singletonStorage;
}
