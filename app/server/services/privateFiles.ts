export interface StoredObjectResult {
  key: string;
  size: number;
  etag?: string;
}

export interface RetrievedObjectResult {
  body: Uint8Array;
  size: number;
  contentType: string;
}

export interface IPrivateStorage {
  readonly driver: "cloudflare-r2" | "in-memory";
  put(
    key: string,
    data: Uint8Array,
    options: { contentType: string; customMetadata?: Record<string, string> },
  ): Promise<StoredObjectResult>;
  get(key: string): Promise<RetrievedObjectResult | null>;
  exists(key: string): Promise<boolean>;
  listKeys(prefix: string, limit?: number): Promise<{ keys: string[]; truncated: boolean }>;
  delete(key: string): Promise<void>;
}

/**
 * Cloudflare Workers `env.FILES` (R2Bucket) adaptörü.
 * Bucket tamamen private kalır; r2.dev veya public custom domain asla kullanılmaz.
 */
export class R2PrivateStorageAdapter implements IPrivateStorage {
  readonly driver = "cloudflare-r2" as const;
  private readonly bucket: R2Bucket;

  constructor(bucket: R2Bucket) {
    this.bucket = bucket;
  }

  async put(
    key: string,
    data: Uint8Array,
    options: { contentType: string; customMetadata?: Record<string, string> },
  ): Promise<StoredObjectResult> {
    const obj = await this.bucket.put(key, data, {
      httpMetadata: { contentType: options.contentType },
      customMetadata: options.customMetadata,
    });
    return {
      key: obj.key,
      size: obj.size,
      etag: obj.etag,
    };
  }

  async get(key: string): Promise<RetrievedObjectResult | null> {
    const obj = await this.bucket.get(key);
    if (!obj) return null;
    const bytes = new Uint8Array(await obj.arrayBuffer());
    return {
      body: bytes,
      size: obj.size,
      contentType: obj.httpMetadata?.contentType || "application/octet-stream",
    };
  }

  async exists(key: string): Promise<boolean> {
    return Boolean(await this.bucket.head(key));
  }

  async listKeys(prefix: string, limit = 1000): Promise<{ keys: string[]; truncated: boolean }> {
    const keys: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.bucket.list({ prefix, cursor, limit: Math.min(1000, Math.max(1, limit - keys.length)) });
      keys.push(...page.objects.map((object) => object.key));
      if (!page.truncated || keys.length >= limit) return { keys: keys.slice(0, limit), truncated: page.truncated || keys.length > limit };
      cursor = page.cursor;
    } while (cursor);
    return { keys, truncated: false };
  }

  async delete(key: string): Promise<void> {
    await this.bucket.delete(key);
  }
}

/**
 * Vitest ve yerel Worker dışı test ortamları için bellek içi R2 uyumlu adaptör.
 * Dosya sistemine (`node:fs`) yazmaz; Workers paketinde de güvenle çalışır.
 */
export class InMemoryPrivateStorageAdapter implements IPrivateStorage {
  readonly driver = "in-memory" as const;
  private readonly objects = new Map<string, { body: Uint8Array; contentType: string }>();

  async put(
    key: string,
    data: Uint8Array,
    options: { contentType: string },
  ): Promise<StoredObjectResult> {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    this.objects.set(key, { body: copy, contentType: options.contentType });
    return { key, size: copy.byteLength };
  }

  async get(key: string): Promise<RetrievedObjectResult | null> {
    const item = this.objects.get(key);
    if (!item) return null;
    return {
      body: item.body,
      size: item.body.byteLength,
      contentType: item.contentType,
    };
  }

  async exists(key: string): Promise<boolean> {
    return this.objects.has(key);
  }

  async listKeys(prefix: string, limit = 1000): Promise<{ keys: string[]; truncated: boolean }> {
    const keys = [...this.objects.keys()].filter((key) => key.startsWith(prefix));
    return { keys: keys.slice(0, limit), truncated: keys.length > limit };
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  clear() {
    this.objects.clear();
  }
}

export const DEFAULT_MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MiB

const ALLOWED_EXTENSION_TO_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".txt": "text/plain",
};

const BLOCKED_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".svg",
  ".xhtml",
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".php",
  ".exe",
  ".dll",
  ".bat",
  ".cmd",
  ".sh",
  ".ps1",
  ".vbs",
  ".jar",
]);

function startsWithBytes(data: Uint8Array, sig: number[]): boolean {
  if (data.byteLength < sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (data[i] !== sig[i]) return false;
  }
  return true;
}

export function extractFileExtension(fileName: string): string {
  const clean = fileName.trim().toLowerCase();
  const lastDot = clean.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === clean.length - 1) return "";
  return clean.slice(lastDot);
}

export function sanitizeDownloadFileName(rawName: string): string {
  const base = rawName.replace(/[/\\]/g, "_").trim();
  const safeAscii = base.replace(/[^a-zA-Z0-9._-]/g, "_");
  return safeAscii.slice(0, 120) || "dosya.bin";
}

export type FileValidationResult =
  | { ok: true; mimeType: string; extension: string; sanitizedName: string }
  | { ok: false; message: string };

/**
 * Dosya uzantısı, allowlist, maksimum boyut ve gerçek magic-byte dosya imzası doğrulaması.
 * HTML, SVG, çalıştırılabilir dosyalar ve sahte uzantılı dosyaları kesin olarak reddeder.
 */
export function validatePrivateUploadFile(input: {
  fileName: string;
  declaredMime?: string | null;
  bytes: Uint8Array;
  maxBytes?: number;
}): FileValidationResult {
  const maxBytes =
    input.maxBytes && Number.isFinite(input.maxBytes) && input.maxBytes > 0
      ? input.maxBytes
      : DEFAULT_MAX_UPLOAD_BYTES;

  if (!input.bytes || input.bytes.byteLength === 0) {
    return { ok: false, message: "Boş dosya yüklenemez." };
  }
  if (input.bytes.byteLength > maxBytes) {
    return {
      ok: false,
      message: `Dosya boyutu izin verilen sınırı (${Math.floor(maxBytes / (1024 * 1024))} MB) aşıyor.`,
    };
  }

  const ext = extractFileExtension(input.fileName);
  if (!ext || BLOCKED_EXTENSIONS.has(ext) || !(ext in ALLOWED_EXTENSION_TO_MIME)) {
    return {
      ok: false,
      message:
        "Desteklenmeyen veya riskli dosya türü. İzin verilen uzantılar: .pdf, .png, .jpg, .jpeg, .webp, .txt",
    };
  }

  const expectedMime = ALLOWED_EXTENSION_TO_MIME[ext]!;
  const declared = (input.declaredMime ?? "").trim().toLowerCase().split(";")[0];
  if (declared && declared !== "application/octet-stream" && declared !== expectedMime) {
    if (!(expectedMime === "image/jpeg" && declared === "image/jpg")) {
      return {
        ok: false,
        message: "Dosya MIME türü uzantıyla eşleşmiyor.",
      };
    }
  }

  const bytes = input.bytes;
  if (ext === ".png") {
    if (!startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
      return { ok: false, message: "PNG dosya imzası (magic bytes) doğrulanamadı." };
    }
  } else if (ext === ".jpg" || ext === ".jpeg") {
    if (!startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
      return { ok: false, message: "JPEG dosya imzası (magic bytes) doğrulanamadı." };
    }
  } else if (ext === ".webp") {
    const riff = startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]);
    const webp =
      bytes.byteLength >= 12 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;
    if (!riff || !webp) {
      return { ok: false, message: "WEBP dosya imzası (magic bytes) doğrulanamadı." };
    }
  } else if (ext === ".pdf") {
    if (!startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
      return { ok: false, message: "PDF dosya imzası (%PDF-) doğrulanamadı." };
    }
  } else if (ext === ".txt") {
    for (let i = 0; i < bytes.byteLength; i++) {
      if (bytes[i] === 0x00) {
        return { ok: false, message: "Metin dosyasında ikili/NUL bayt tespit edildi." };
      }
    }
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, 4096)).toLowerCase();
      if (
        text.includes("<script") ||
        text.includes("<!doctype html") ||
        text.includes("<html") ||
        text.includes("<svg")
      ) {
        return { ok: false, message: "HTML/SVG/Betik içeren dosyalar güvenlik nedeniyle reddedilir." };
      }
    } catch {
      return { ok: false, message: "Geçersiz UTF-8 metin dosyası." };
    }
  }

  return {
    ok: true,
    mimeType: expectedMime,
    extension: ext,
    sanitizedName: sanitizeDownloadFileName(input.fileName),
  };
}

export { sha256BytesHex as computeSha256Hex } from "~/server/services/webCrypto";
