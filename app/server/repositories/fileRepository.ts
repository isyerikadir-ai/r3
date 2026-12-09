import { and, desc, eq, ne } from "drizzle-orm";
import type { AppDatabase } from "~/server/db/ports";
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
import { recordAuditLog } from "~/server/services/security";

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

  await storage.put(r2Key, params.bytes, {
    contentType: validation.mimeType,
    customMetadata: {
      fileId,
      scope: params.scope,
      sha256: sha256Hex,
    },
  });

  const now = new Date();
  try {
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
      createdAt: now,
    });
  } catch (err) {
    await storage.delete(r2Key);
    throw err;
  }

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "PRIVATE_FILE_UPLOADED",
    targetType: "private_file",
    targetId: fileId,
    description: `${validation.sanitizedName} (${validation.mimeType}, ${params.bytes.byteLength} bayt) R2 özel alanına yüklendi.`,
    details: {
      scope: params.scope,
      driver: storage.driver,
      sizeBytes: params.bytes.byteLength,
    },
    request: params.request,
  });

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
    .where(and(eq(privateFiles.ownerCustomerId, customerId), ne(privateFiles.scope, "admin_internal")))
    .orderBy(desc(privateFiles.createdAt));
}

export async function listPrivateFilesForTicket(db: AppDatabase, ticketId: string) {
  return db
    .select()
    .from(privateFiles)
    .where(eq(privateFiles.ticketId, ticketId))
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
      .where(ne(privateFiles.scope, "admin_internal"))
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

  await storage.delete(file.r2Key);
  await db.delete(privateFiles).where(eq(privateFiles.id, file.id));

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "PRIVATE_FILE_DELETED",
    targetType: "private_file",
    targetId: file.id,
    description: `${file.originalFileName} özel depolamadan silindi.`,
    request: params.request,
  });
}
