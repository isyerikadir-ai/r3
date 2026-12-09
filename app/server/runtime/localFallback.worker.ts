import type { AppDatabase, IDatabaseAdapter } from "~/server/db/ports";
import { UnavailableEmailProvider, type IEmailProvider } from "~/server/services/email";
import type { IPrivateStorage } from "~/server/services/privateFiles";

function throwMissingRuntime(): never {
  throw new Error(
    "Cloudflare Workers ortamında istek bağlamı (RequestRuntime) bulunamadı; worker entrypoint üzerinden çalışılmalıdır.",
  );
}

export function createNodeLocalDatabaseBundle(): {
  adapter: IDatabaseAdapter;
  db: AppDatabase;
  dbPath: string;
} {
  return throwMissingRuntime();
}

export function getNodeLocalDatabase(): {
  adapter: IDatabaseAdapter;
  db: AppDatabase;
  dbPath: string;
} {
  return throwMissingRuntime();
}

export function resetNodeLocalDatabaseForTests(): void {
  // Worker ortamında no-op
}

export function getNodeLocalEmailProvider(): IEmailProvider {
  return new UnavailableEmailProvider();
}

export function getNodeLocalStorage(): IPrivateStorage {
  return throwMissingRuntime();
}
