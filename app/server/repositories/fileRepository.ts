import { and, desc, eq, inArray, ne } from "drizzle-orm";
import type { AppDatabase, AtomicExecutionOptions } from "~/server/db/ports";
import { getAdapterForDb } from "~/server/db/client";
import {
  privateFiles,
  projects,
  supportTickets,
  type AppRoleCode,
  type PrivateFileScope,
} from "~/server/db/schema";
import { readServerSecret } from "~/server/runtime/requestContext";
import {
  computeSha256Hex,
  DEFAULT_MAX_UPLOAD_BYTES,
  sanitizeDownloadFileName,
  validatePrivateUploadFile,
  type IPrivateStorage,
} from "~/server/services/privateFiles";
import { buildAuditLogStep, hashClientIp, recordAuditLog } from "~/server/services/security";

export function getMaxUploadBytesLimit(): number {
  const raw = readServerSecret("R2_MAX_UPLOAD_BYTES");
  if (!raw) return DEFAULT_MAX_UPLOAD_BYTES;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_UPLOAD_BYTES;
}

export async function uploadPrivateFile(
  db: AppDatabase,
  storage: IPrivateStorage,
  params: {
    fileName: string;
    declaredMime?: string | null;
    bytes: Uint8Array;
    scope: PrivateFileScope;
    projectId?: string | null;
    ticketId?: string | null;
    ownerCustomerId?: string | null;
    actorUserId: string;
    actorRole: AppRoleCode;
    actorCustomerId?: string | null;
    maxBytes?: number;
    request?: Request;
    atomicOptions?: AtomicExecutionOptions;
  },
) {
  let resolvedCustomerId: string | null = params.ownerCustomerId ?? null;
  const projectId = params.projectId?.trim() || null;
  const ticketId = params.ticketId?.trim() || null;

  if (params.scope === "admin_internal") {
    if (params.actorRole !== "admin") {
      throw new Error("Yönetici dahili dosyaları yalnızca admin rolü tarafından yüklenebilir.");
    }
  } else if (params.scope === "ticket_attachment") {
    if (!ticketId) {
      throw new Error("Destek eki yüklemek için geçerli bir destek talebi kimliği gereklidir.");
    }
    const [ticket] = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.id, ticketId))
      .limit(1);
    if (!ticket) {
      throw new Error("İlgili destek talebi bulunamadı.");
    }
    if (params.actorRole === "customer" && ticket.customerId !== params.actorCustomerId) {
      await recordAuditLog(db, {
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: "PRIVATE_FILE_UPLOAD_DENIED_IDOR",
        targetType: "support_ticket",
        targetId: ticketId,
        outcome: "denied",
        description: "Müşteri başka müşterinin destek talebine dosya yüklemeye çalıştı.",
        request: params.request,
      });
      throw new Error("Bu destek talebine dosya yükleme yetkiniz yok.");
    }
    resolvedCustomerId = ticket.customerId;
  } else if (params.scope === "project_delivery") {
    if (!projectId) {
      throw new Error("Proje dosyası için geçerli bir proje kimliği gereklidir.");
    }
    const [proj] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!proj) {
      throw new Error("İlgili proje bulunamadı.");
    }
    if (params.actorRole === "customer" && proj.customerId !== params.actorCustomerId) {
      await recordAuditLog(db, {
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: "PRIVATE_FILE_UPLOAD_DENIED_IDOR",
        targetType: "project",
        targetId: projectId,
        outcome: "denied",
        description: "Müşteri başka müşterinin projesine dosya yüklemeye çalıştı.",
        request: params.request,
      });
      throw new Error("Bu projeye dosya yükleme yetkiniz yok.");
    }
    resolvedCustomerId = proj.customerId;
  }

  const maxBytes = params.maxBytes ?? getMaxUploadBytesLimit();
  const validation = validatePrivateUploadFile({
    fileName: params.fileName,
    declaredMime: params.declaredMime,
    bytes: params.bytes,
    maxBytes,
  });
  if (!validation.ok) {
    throw new Error(validation.message);
  }

  const sha256Hex = await computeSha256Hex(params.bytes);
  const fileId = crypto.randomUUID();
  // R2 nesne anahtarı dosya adından veya müşteri kodundan tahmin edilemeyecek UUID yapısındadır.
  const r2Key = `priv/${crypto.randomUUID()}`;

  const now = new Date();
  await db.insert(privateFiles).values({
      id: fileId,
      ownerCustomerId: resolvedCustomerId,
      projectId,
      ticketId,
      scope: params.scope,
      originalFileName: validation.sanitizedName,
      r2Key,
      mimeType: validation.mimeType,
      sizeBytes: params.bytes.byteLength,
      sha256Hex,
      uploadedByUserId: params.actorUserId,
      uploadedByRole: params.actorRole,
      deleteStatus: "upload_pending",
      createdAt: now,
    });
  try {
    await storage.put(r2Key, params.bytes, {
      contentType: validation.mimeType,
      customMetadata: { fileId, scope: params.scope, sha256: sha256Hex },
    });
  } catch (err) {
    await db.update(privateFiles).set({ deleteStatus: "upload_failed" }).where(eq(privateFiles.id, fileId));
    throw err;
  }

  await getAdapterForDb(db).executeAtomic(
    [
      {
        sql: `UPDATE private_files SET delete_status = 'active' WHERE id = ? AND delete_status = 'upload_pending'`,
        params: [fileId],
        minChanges: 1,
      },
      {
        sql: `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, details_json, ip_hash, created_at) VALUES (?, ?, ?, 'PRIVATE_FILE_UPLOADED', 'private_file', ?, 'success', ?, ?, ?, ?)`,
        params: [
          crypto.randomUUID(),
          params.actorUserId,
          params.actorRole,
          fileId,
          `${validation.sanitizedName} (${validation.mimeType}, ${params.bytes.byteLength} bayt) özel depolamaya yüklendi.`,
          JSON.stringify({
            scope: params.scope,
            driver: storage.driver,
            sizeBytes: params.bytes.byteLength,
          }),
          params.request ? hashClientIp(params.request) : null,
          now.getTime(),
        ],
      },
    ],
    params.atomicOptions,
  );

  return {
    fileId,
    originalFileName: validation.sanitizedName,
    mimeType: validation.mimeType,
    sizeBytes: params.bytes.byteLength,
    r2Key,
  };
}

export async function listPrivateFilesForCustomer(db: AppDatabase, customerId: string) {
  return db
    .select()
    .from(privateFiles)
    .where(and(eq(privateFiles.ownerCustomerId, customerId), ne(privateFiles.scope, "admin_internal"), eq(privateFiles.deleteStatus, "active")))
    .orderBy(desc(privateFiles.createdAt));
}

export async function listPrivateFilesForTicket(db: AppDatabase, ticketId: string) {
  return db
    .select()
    .from(privateFiles)
    .where(and(eq(privateFiles.ticketId, ticketId), eq(privateFiles.deleteStatus, "active")))
    .orderBy(desc(privateFiles.createdAt));
}

export async function listPrivateFilesForStaff(db: AppDatabase, role: AppRoleCode) {
  if (role === "admin") {
    return db.select().from(privateFiles).orderBy(desc(privateFiles.createdAt));
  }
  if (role === "support") {
    return db
      .select()
      .from(privateFiles)
      .where(and(ne(privateFiles.scope, "admin_internal"), eq(privateFiles.deleteStatus, "active")))
      .orderBy(desc(privateFiles.createdAt));
  }
  return [];
}

export async function downloadPrivateFileAuthorized(
  db: AppDatabase,
  storage: IPrivateStorage,
  params: {
    fileId: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    actorCustomerId?: string | null;
    request?: Request;
  },
): Promise<
  | {
      ok: true;
      file: typeof privateFiles.$inferSelect;
      bytes: Uint8Array;
      downloadFileName: string;
    }
  | { ok: false; status: 403 | 404; message: string }
> {
  const [file] = await db
    .select()
    .from(privateFiles)
    .where(eq(privateFiles.id, params.fileId))
    .limit(1);

  if (!file) {
    return { ok: false, status: 404, message: "Dosya bulunamadı." };
  }
  if (file.deleteStatus !== "active") return { ok: false, status: 404, message: "Dosya şu anda kullanılamıyor." };

  let authorized = false;
  if (params.actorRole === "admin") {
    authorized = true;
  } else if (params.actorRole === "support") {
    authorized = file.scope !== "admin_internal";
  } else if (params.actorRole === "customer") {
    authorized =
      file.scope !== "admin_internal" &&
      Boolean(params.actorCustomerId) &&
      file.ownerCustomerId === params.actorCustomerId;
  }

  if (!authorized) {
    await recordAuditLog(db, {
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      action: "PRIVATE_FILE_ACCESS_DENIED_IDOR",
      targetType: "private_file",
      targetId: file.id,
      outcome: "denied",
      description: "Yetkisiz kullanıcı veya başka müşterinin dosya indirme girişimi reddedildi.",
      request: params.request,
    });
    return { ok: false, status: 403, message: "Bu dosyaya erişim yetkiniz bulunmamaktadır." };
  }

  const stored = await storage.get(file.r2Key);
  if (!stored) {
    return { ok: false, status: 404, message: "Dosya içeriği R2 depolama alanında bulunamadı." };
  }

  return {
    ok: true,
    file,
    bytes: stored.body,
    downloadFileName: sanitizeDownloadFileName(file.originalFileName),
  };
}

export async function deletePrivateFileAuthorized(
  db: AppDatabase,
  storage: IPrivateStorage,
  params: {
    fileId: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    actorCustomerId?: string | null;
    request?: Request;
    atomicOptions?: AtomicExecutionOptions;
  },
) {
  const [file] = await db
    .select()
    .from(privateFiles)
    .where(eq(privateFiles.id, params.fileId))
    .limit(1);

  if (!file) {
    throw new Error("Dosya bulunamadı.");
  }

  const allowed =
    params.actorRole === "admin" ||
    (params.actorRole === "support" && file.scope !== "admin_internal") ||
    (params.actorRole === "customer" &&
      file.scope === "ticket_attachment" &&
      file.ownerCustomerId === params.actorCustomerId &&
      file.uploadedByUserId === params.actorUserId);

  if (!allowed) {
    await recordAuditLog(db, {
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      action: "PRIVATE_FILE_DELETE_DENIED",
      targetType: "private_file",
      targetId: file.id,
      outcome: "denied",
      request: params.request,
    });
    throw new Error("Bu dosyayı silme yetkiniz bulunmamaktadır.");
  }

  if (file.deleteStatus === "active") {
    await getAdapterForDb(db).executeAtomic([
      { sql: `UPDATE private_files SET delete_status = 'delete_pending' WHERE id = ? AND delete_status = 'active'`, params: [file.id], minChanges: 1 },
    ]);
  }
  await storage.delete(file.r2Key);
  await getAdapterForDb(db).executeAtomic(
    [
      {
        sql: `DELETE FROM private_files WHERE id = ? AND delete_status = 'delete_pending'`,
        params: [file.id],
        minChanges: 1,
      },
      {
        sql: `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, ip_hash, created_at) VALUES (?, ?, ?, 'PRIVATE_FILE_DELETED', 'private_file', ?, 'success', ?, ?, ?)`,
        params: [
          crypto.randomUUID(),
          params.actorUserId,
          params.actorRole,
          file.id,
          `${file.originalFileName} özel depolamadan silindi.`,
          params.request ? hashClientIp(params.request) : null,
          Date.now(),
        ],
      },
    ],
    params.atomicOptions,
  );
}

/**
 * Fiziksel dosyası silinmiş veya başarısız yükleme/silme aşamasında yarım kalmış
 * (`delete_pending`, `upload_failed`) kayıtları güvenli ve idempotent biçimde uzlaştırıp temizler.
 */
export async function reconcilePendingPrivateFiles(
  db: AppDatabase,
  storage: IPrivateStorage,
  limit = 50,
): Promise<{ reconciled: number; failed: number }> {
  const pending = await db
    .select()
    .from(privateFiles)
    .where(inArray(privateFiles.deleteStatus, ["delete_pending", "pending_delete", "upload_failed"]))
    .limit(Math.min(Math.max(limit, 1), 100));

  const adapter = getAdapterForDb(db);
  let reconciled = 0;
  let failed = 0;

  for (const row of pending) {
    try {
      await storage.delete(row.r2Key);
      await adapter.executeAtomic([
        {
          sql: `DELETE FROM private_files WHERE id = ? AND delete_status IN ('delete_pending', 'pending_delete', 'upload_failed')`,
          params: [row.id],
        },
        buildAuditLogStep({
          actorRole: "system",
          action: "PRIVATE_FILE_RECONCILED",
          targetType: "private_file",
          targetId: row.id,
          description: `${row.originalFileName} uzlaştırma (reconciliation) süreciyle temizlendi.`,
        }),
      ]);
      reconciled += 1;
    } catch {
      failed += 1;
    }
  }

  return { reconciled, failed };
}

/** Admin-only read-only reconciliation inventory. It never deletes or activates files. */
export async function inspectPrivateFileReconciliation(db: AppDatabase, storage: IPrivateStorage, actorRole: AppRoleCode) {
  if (actorRole !== "admin") throw new Error("Dosya uzlaştırma incelemesi yalnızca yöneticilere açıktır.");
  const rows = await db.select().from(privateFiles).where(ne(privateFiles.deleteStatus, "active")).orderBy(desc(privateFiles.createdAt));
  const [knownKeys, inventory] = await Promise.all([
    db.select({ r2Key: privateFiles.r2Key }).from(privateFiles),
    storage.listKeys("priv/", 1000),
  ]);
  const knownKeySet = new Set(knownKeys.map((row) => row.r2Key));
  const lifecycleRows = await Promise.all(rows.map(async (file) => ({
    fileId: file.id,
    status: file.deleteStatus,
    objectPresent: await storage.exists(file.r2Key),
    actionRequired: true as const,
  })));
  const orphanRows = inventory.keys.filter((key) => !knownKeySet.has(key)).map((key) => ({
    fileId: null,
    storageKey: key,
    status: "orphan_object" as const,
    objectPresent: true,
    actionRequired: true as const,
  }));
  return { files: [...lifecycleRows, ...orphanRows], inventoryTruncated: inventory.truncated };
}
