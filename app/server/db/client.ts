import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema";

export type AppDatabase = BetterSQLite3Database<typeof schema>;

export interface DatabaseBundle {
  sqlite: Database.Database;
  db: AppDatabase;
  dbPath: string;
}

const DEFAULT_DB_PATH = resolve(process.cwd(), "data/pok.local.sqlite");
const MIGRATIONS_FOLDER = resolve(process.cwd(), "drizzle");

let singletonBundle: DatabaseBundle | null = null;

function seedBaseRows(sqlite: Database.Database) {
  const now = Date.now();
  const insertRole = sqlite.prepare(`
    INSERT OR IGNORE INTO roles (id, code, name, description, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertRole.run("role-customer", "customer", "Müşteri", "Varsayılan müşteri hesabı rolü", now);
  insertRole.run("role-support", "support", "Destek Personeli", "Gelecek destek ekibi rolü", now);
  insertRole.run("role-admin", "admin", "Yönetici", "Tam yetkili platform yöneticisi", now);

  sqlite
    .prepare(
      `INSERT OR IGNORE INTO customer_sequences (key, prefix, current_val, updated_at)
       VALUES ('customer', 'M-', 100000, ?)`,
    )
    .run(now);
}

/**
 * Verilen SQLite yoluyla kalıcı veritabanı bağlantısı kurar, migration'ları uygular ve temel rolleri/sayacı hazırlar.
 */
export function createDatabaseBundle(customDbPath?: string): DatabaseBundle {
  const dbPath = customDbPath || process.env.POK_DB_PATH || DEFAULT_DB_PATH;
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const sqlite = new Database(dbPath);
  sqlite.pragma("foreign_keys = ON");
  if (dbPath !== ":memory:") {
    sqlite.pragma("journal_mode = WAL");
  }
  sqlite.pragma("busy_timeout = 5000");

  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  seedBaseRows(sqlite);

  return { sqlite, db, dbPath };
}

/**
 * Yerel Node sunucusu için kalıcı tekil veritabanı örneği döner.
 * Aşama 7'de Cloudflare Workers üzerinde istek bazlı D1 drizzle örneğiyle değiştirilecektir.
 */
export function getLocalDatabase(): DatabaseBundle {
  if (!singletonBundle) {
    singletonBundle = createDatabaseBundle();
  }
  return singletonBundle;
}

export function resetLocalDatabaseForTests() {
  if (singletonBundle) {
    singletonBundle.sqlite.close();
    singletonBundle = null;
  }
}
