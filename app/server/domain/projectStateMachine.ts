import type { ProjectStatus } from "~/server/db/schema";

/**
 * Merkezi proje durum geçiş tablosu (State Machine).
 * Doğrudan başlangıçtan teslim (`brief_pending -> delivered`), iptal edilmiş veya teslim edilmiş
 * projeden geriye dönüş gibi iş kurallarına aykırı tüm geçişler reddedilir.
 */
export const PROJECT_ALLOWED_TRANSITIONS: Record<ProjectStatus, readonly ProjectStatus[]> = {
  brief_pending: ["reviewing", "designing", "cancelled"],
  reviewing: ["brief_pending", "designing", "preview_ready", "revision_pending", "cancelled"],
  designing: ["preview_ready", "revision_pending", "approval_pending", "cancelled"],
  preview_ready: ["revision_pending", "approval_pending", "published", "delivered", "cancelled"],
  revision_pending: ["revision_in_progress", "preview_ready", "approval_pending", "cancelled"],
  revision_in_progress: ["preview_ready", "revision_pending", "approval_pending", "cancelled"],
  approval_pending: ["revision_pending", "published", "delivered", "cancelled"],
  published: ["delivered", "revision_pending"],
  delivered: [],
  cancelled: [],
};

export function isProjectTransitionAllowed(fromStatus: ProjectStatus, toStatus: ProjectStatus): boolean {
  const allowed = PROJECT_ALLOWED_TRANSITIONS[fromStatus] ?? [];
  return allowed.includes(toStatus);
}

export function assertProjectTransition(fromStatus: ProjectStatus, toStatus: ProjectStatus): void {
  if (fromStatus === toStatus) {
    throw new Error(`Proje zaten '${toStatus}' durumundadır.`);
  }
  if (!isProjectTransitionAllowed(fromStatus, toStatus)) {
    throw new Error(
      `Geçersiz proje durum geçişi: '${fromStatus}' durumundan '${toStatus}' durumuna doğrudan geçilemez.`,
    );
  }
}

export const BRIEF_EDITABLE_PROJECT_STATUSES: readonly ProjectStatus[] = [
  "brief_pending",
  "reviewing",
];

export const REVISION_ELIGIBLE_PROJECT_STATUSES: readonly ProjectStatus[] = [
  "reviewing",
  "designing",
  "preview_ready",
  "revision_pending",
  "revision_in_progress",
  "approval_pending",
  "published",
];

export type ParsedSnapshotRevisionPolicy =
  | { valid: true; kind: "unlimited" }
  | { valid: true; kind: "none" }
  | { valid: true; kind: "capped"; limit: number }
  | { valid: false; reason: string };

/**
 * Sipariş anındaki `service_product_snapshots.scope_json` alanından revizyon hakkı politikasını çözer.
 * - `null`: sınırsız revizyon
 * - `0`: dahil revizyon hakkı yok
 * - Pozitif tam sayı: belirtilen sayıda revizyon
 * - `undefined`, negatif, kesirli veya bozuk JSON: GÜVENLİ BAŞARISIZLIK (`valid: false`)
 */
export function parseSnapshotRevisionPolicy(scopeJson: string | null | undefined): ParsedSnapshotRevisionPolicy {
  if (!scopeJson || !scopeJson.trim()) {
    return {
      valid: false,
      reason: "Sipariş kapsam (snapshot) verisi boş; otomatik revizyon hakkı doğrulanamadı.",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(scopeJson);
  } catch {
    return {
      valid: false,
      reason: "Sipariş kapsam (snapshot) JSON verisi bozuk; yönetici incelemesi gerekiyor.",
    };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {
      valid: false,
      reason: "Sipariş kapsam (snapshot) nesne biçiminde değil; yönetici incelemesi gerekiyor.",
    };
  }

  const record = parsed as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(record, "revisionLimit")) {
    return {
      valid: false,
      reason: "Sipariş snapshot verisinde 'revisionLimit' alanı eksik; yönetici incelemesi gerekiyor.",
    };
  }

  const rawLimit = record.revisionLimit;
  if (rawLimit === null) {
    return { valid: true, kind: "unlimited" };
  }

  if (typeof rawLimit !== "number" || !Number.isInteger(rawLimit) || rawLimit < 0) {
    return {
      valid: false,
      reason: "Sipariş snapshot verisindeki 'revisionLimit' değeri geçersiz; yönetici incelemesi gerekiyor.",
    };
  }

  if (rawLimit === 0) {
    return { valid: true, kind: "none" };
  }

  return { valid: true, kind: "capped", limit: rawLimit };
}

export type RevisionStatus = "requested" | "in_progress" | "completed" | "rejected";

const REVISION_ALLOWED_TRANSITIONS: Record<RevisionStatus, readonly RevisionStatus[]> = {
  requested: ["in_progress", "completed", "rejected"],
  in_progress: ["completed", "rejected", "requested"],
  completed: [],
  rejected: [],
};

export function assertRevisionTransition(fromStatus: RevisionStatus, toStatus: RevisionStatus): void {
  if (fromStatus === toStatus) return;
  const allowed = REVISION_ALLOWED_TRANSITIONS[fromStatus] ?? [];
  if (!allowed.includes(toStatus)) {
    throw new Error(
      `Geçersiz revizyon durum geçişi: '${fromStatus}' durumundaki revizyon '${toStatus}' olarak değiştirilemez.`,
    );
  }
}
