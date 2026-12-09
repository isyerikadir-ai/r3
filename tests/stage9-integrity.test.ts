// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LocalSqliteAdapter } from "~/server/db/adapters/localSqlite";
import { uploadPrivateFile, inspectPrivateFileReconciliation, deletePrivateFileAuthorized } from "~/server/repositories/fileRepository";
import { InMemoryPrivateStorageAdapter } from "~/server/services/privateFiles";
import { dispatchEmailNotification, queueEmailNotification } from "~/server/services/notificationOutbox";
import type { IEmailProvider, OutgoingEmail } from "~/server/services/email";
import { parseRevisionLimitFromSnapshot } from "~/server/repositories/projectRepository";

describe("Aşama 9 — atomik SQLite işlemleri", () => {
  const dirs: string[] = [];
  afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

  it("ara adım başarısız olunca önceki kayıtları geri alır", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pok-stage9-"));
    dirs.push(dir);
    const adapter = new LocalSqliteAdapter(join(dir, "test.sqlite"));
    const rowId = crypto.randomUUID();
    try {
      await expect(adapter.executeAtomic([
        { sql: `INSERT INTO audit_logs (id, action, target_type, target_id, outcome) VALUES (?, 'TEST', 'test', 'target', 'success')`, params: [rowId] },
        { sql: `INSERT INTO __stage9_missing_table__ (id) VALUES (1)`, params: [] },
      ])).rejects.toThrow();
      const row = adapter.sqlite.prepare(`SELECT id FROM audit_logs WHERE id = ?`).get(rowId);
      expect(row).toBeUndefined();
    } finally {
      adapter.close();
    }
  });

  it("snapshot revizyon semantiğinde null sınırsız, 0 kapalıdır ve bozuk değerler reddedilir", () => {
    expect(parseRevisionLimitFromSnapshot('{"revisionLimit":null}')).toBeNull();
    expect(parseRevisionLimitFromSnapshot('{"revisionLimit":0}')).toBe(0);
    expect(parseRevisionLimitFromSnapshot('{"revisionLimit":2}')).toBe(2);
    for (const malformed of ["{", "{}", "[]", '{"revisionLimit":-1}', '{"revisionLimit":"unlimited"}']) {
      expect(() => parseRevisionLimitFromSnapshot(malformed)).toThrow();
    }
  });

  it("audit yazımı başarısız upload metadata'sını pending bırakır ve dosyayı reconciliation için bulur", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pok-stage9-file-"));
    dirs.push(dir);
    const adapter = new LocalSqliteAdapter(join(dir, "test.sqlite"));
    const userId = crypto.randomUUID();
    adapter.sqlite.prepare(`INSERT INTO users (id, name, first_name, last_name, email, created_at, updated_at) VALUES (?, 'Stage Nine', 'Stage', 'Nine', ?, ?, ?)`)
      .run(userId, `${userId}@example.test`, Date.now(), Date.now());
    const storage = new InMemoryPrivateStorageAdapter();
    adapter.sqlite.exec(`CREATE TRIGGER fail_stage9_file_audit BEFORE INSERT ON audit_logs WHEN NEW.action = 'PRIVATE_FILE_UPLOADED' BEGIN SELECT RAISE(ABORT, 'injected audit failure'); END`);
    try {
      await expect(uploadPrivateFile(adapter.db, storage, {
        fileName: "notes.txt",
        declaredMime: "text/plain",
        bytes: new TextEncoder().encode("hello"),
        scope: "admin_internal",
        actorUserId: userId,
        actorRole: "admin",
      })).rejects.toThrow();
      const pending = adapter.sqlite.prepare(`SELECT id, delete_status, r2_key FROM private_files`).get() as { id: string; delete_status: string; r2_key: string };
      expect(pending.delete_status).toBe("upload_pending");
      expect(await storage.get(pending.r2_key)).not.toBeNull();
      await storage.put("priv/orphan-object", new TextEncoder().encode("orphan"), { contentType: "text/plain" });
      const inventory = await inspectPrivateFileReconciliation(adapter.db, storage, "admin");
      expect(inventory.inventoryTruncated).toBe(false);
      expect(inventory.files).toEqual([
        { fileId: pending.id, status: "upload_pending", objectPresent: true, actionRequired: true },
        { fileId: null, storageKey: "priv/orphan-object", status: "orphan_object", objectPresent: true, actionRequired: true },
      ]);
    } finally {
      adapter.close();
    }
  });

  it("notification eventKey mükerrer kuyruğu önler ve başarısız sağlayıcı gönderimini gecikmeli retry eder", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pok-stage9-mail-"));
    dirs.push(dir);
    const adapter = new LocalSqliteAdapter(join(dir, "test.sqlite"));
    const userId = crypto.randomUUID();
    adapter.sqlite.prepare(`INSERT INTO users (id, name, first_name, last_name, email, created_at, updated_at) VALUES (?, 'Stage Nine', 'Stage', 'Nine', ?, ?, ?)`)
      .run(userId, `${userId}@example.test`, Date.now(), Date.now());
    const email: OutgoingEmail = { to: `${userId}@example.test`, subject: "Talep alındı", templateKey: "support_update", actionUrl: "", html: "<p>Alındı</p>", text: "Talebiniz alındı." };
    const provider: IEmailProvider = { send: async () => ({ sent: false, provider: "local-preview", errorCode: "E_TEMPORARY" }) };
    try {
      const id = await queueEmailNotification(adapter.db, { eventKey: "ticket-created:once", userId, email });
      expect(await queueEmailNotification(adapter.db, { eventKey: "ticket-created:once", userId, email })).toBe(id);
      const first = await dispatchEmailNotification(adapter.db, adapter, provider, id);
      expect(first).toMatchObject({ sent: false, skipped: false, errorCode: "E_TEMPORARY" });
      const failed = adapter.sqlite.prepare(`SELECT status, attempt_count FROM notifications WHERE id = ?`).get(id) as { status: string; attempt_count: number };
      expect(failed).toEqual({ status: "failed", attempt_count: 1 });
      adapter.sqlite.prepare(`UPDATE notifications SET next_retry_at = ? WHERE id = ?`).run(Date.now() - 1, id);
      const successProvider: IEmailProvider = { send: async () => ({ sent: true, provider: "local-preview" }) };
      expect(await dispatchEmailNotification(adapter.db, adapter, successProvider, id)).toMatchObject({ sent: true, skipped: false });
      const sent = adapter.sqlite.prepare(`SELECT status, attempt_count, sent_at FROM notifications WHERE id = ?`).get(id) as { status: string; attempt_count: number; sent_at: number | null };
      expect(sent.status).toBe("sent");
      expect(sent.attempt_count).toBe(2);
      expect(sent.sent_at).toBeTruthy();
    } finally {
      adapter.close();
    }
  });

  it("fiziksel silme sonrası metadata hatası dosyayı delete_pending bırakır ve uzlaştırmada görünür", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pok-stage9-delete-"));
    dirs.push(dir);
    const adapter = new LocalSqliteAdapter(join(dir, "test.sqlite"));
    const userId = crypto.randomUUID();
    adapter.sqlite.prepare(`INSERT INTO users (id, name, first_name, last_name, email, created_at, updated_at) VALUES (?, 'Stage Nine', 'Stage', 'Nine', ?, ?, ?)`)
      .run(userId, `${userId}@example.test`, Date.now(), Date.now());
    const storage = new InMemoryPrivateStorageAdapter();
    try {
      const uploaded = await uploadPrivateFile(adapter.db, storage, {
        fileName: "notes.txt", declaredMime: "text/plain", bytes: new TextEncoder().encode("hello"),
        scope: "admin_internal", actorUserId: userId, actorRole: "admin",
      });
      adapter.sqlite.exec(`CREATE TRIGGER fail_stage9_file_delete BEFORE DELETE ON private_files BEGIN SELECT RAISE(ABORT, 'injected metadata delete failure'); END`);
      await expect(deletePrivateFileAuthorized(adapter.db, storage, { fileId: uploaded.fileId, actorUserId: userId, actorRole: "admin" })).rejects.toThrow();
      const pending = adapter.sqlite.prepare(`SELECT delete_status FROM private_files WHERE id = ?`).get(uploaded.fileId) as { delete_status: string };
      expect(pending.delete_status).toBe("delete_pending");
      expect(await storage.get(uploaded.r2Key)).toBeNull();
      expect(await inspectPrivateFileReconciliation(adapter.db, storage, "admin")).toEqual({
        files: [{ fileId: uploaded.fileId, status: "delete_pending", objectPresent: false, actionRequired: true }],
        inventoryTruncated: false,
      });
    } finally {
      adapter.close();
    }
  });
});
