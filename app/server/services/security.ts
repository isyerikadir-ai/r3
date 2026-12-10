import { createHash, randomUUID } from "node:crypto";
import type { AppDatabase, AtomicSqlStep } from "~/server/db/ports";
import { auditLogs, consentRecords } from "~/server/db/schema";

const NEVER_INDEX_PATHS = new Set([
  "/giris",
  "/kayit",
  "/sifremi-unuttum",
  "/sifre-sifirla",
  "/eposta-dogrula",
  "/destek-takip",
]);

export function applyBaselineSecurityHeaders(
  input: HeadersInit,
  requestUrl: string,
  options: { forceNoStore?: boolean } = {},
): Headers {
  const headers = new Headers(input);
  const url = new URL(requestUrl);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

  if (url.protocol === "https:") {
    headers.set("Strict-Transport-Security", "max-age=31536000");
  }

  const privatePath =
    /^\/(?:panel|yonetim|api)(?:\/|$)/.test(url.pathname) || NEVER_INDEX_PATHS.has(url.pathname);
  if (privatePath) {
    headers.set("X-Robots-Tag", "noindex, nofollow");
    headers.set("Cache-Control", "private, no-store, max-age=0");
  }
  if (options.forceNoStore) headers.set("Cache-Control", "no-store");
  return headers;
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * E-posta HTML şablonlarında kullanıcı girdilerinden kaynaklı HTML enjeksiyonunu önler.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip");
  const xff = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return cfIp || xff || "127.0.0.1";
}

export function hashClientIp(request: Request): string {
  return sha256Hex(getClientIp(request)).slice(0, 24);
}

/**
 * Parola politikası: en az 10 karakter, en az 1 büyük harf, 1 küçük harf ve 1 rakam.
 */
export function validatePasswordPolicy(password: string): string | null {
  if (password.length < 10) {
    return "Şifre en az 10 karakter olmalıdır.";
  }
  if (password.length > 128) {
    return "Şifre en fazla 128 karakter olabilir.";
  }
  if (!/[A-ZÇĞİÖŞÜ]/.test(password)) {
    return "Şifre en az 1 büyük harf içermelidir.";
  }
  if (!/[a-zçğıöşü]/.test(password)) {
    return "Şifre en az 1 küçük harf içermelidir.";
  }
  if (!/[0-9]/.test(password)) {
    return "Şifre en az 1 rakam içermelidir.";
  }
  return null;
}

/**
 * State değiştiren POST isteklerinde CSRF / Origin kontrolü.
 */
export function assertSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    // Aynı siteden form/fetch dışı sunucu içi test çağrılarında sec-fetch-site kontrolü
    const fetchSite = request.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
      return false;
    }
    return true;
  }
  const reqOrigin = new URL(request.url).origin;
  return origin === reqOrigin;
}

export interface AuditLogInput {
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  targetType: string;
  targetId: string;
  outcome?: "success" | "failed" | "denied";
  description?: string | null;
  details?: Record<string, unknown>;
  request?: Request;
  nowMs?: number;
}

export function buildAuditLogStep(params: AuditLogInput): AtomicSqlStep {
  return {
    sql: `INSERT INTO audit_logs
          (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, details_json, ip_hash, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      crypto.randomUUID(),
      params.actorUserId ?? null,
      params.actorRole ?? null,
      params.action,
      params.targetType,
      params.targetId,
      params.outcome ?? "success",
      params.description ?? null,
      params.details ? JSON.stringify(params.details) : null,
      params.request ? hashClientIp(params.request) : null,
      params.nowMs ?? Date.now(),
    ],
  };
}

export async function recordAuditLog(db: AppDatabase, params: AuditLogInput) {
  await db.insert(auditLogs).values({
    id: randomUUID(),
    actorUserId: params.actorUserId ?? null,
    actorRole: params.actorRole ?? null,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    outcome: params.outcome ?? "success",
    description: params.description ?? null,
    detailsJson: params.details ? JSON.stringify(params.details) : null,
    ipHash: params.request ? hashClientIp(params.request) : null,
  });
}

export async function recordConsent(
  db: AppDatabase,
  params: {
    userId: string;
    consentType: "kvkk_aydinlatma_ack" | "terms" | "marketing_explicit_consent";
    documentVersion: string;
    accepted: boolean;
    request?: Request;
  },
) {
  await db.insert(consentRecords).values({
    id: randomUUID(),
    userId: params.userId,
    consentType: params.consentType,
    documentVersion: params.documentVersion,
    accepted: params.accepted,
    ipHash: params.request ? hashClientIp(params.request) : null,
    userAgent: params.request?.headers.get("user-agent")?.slice(0, 200) ?? null,
  });
}
