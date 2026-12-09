/**
 * Cloudflare Workers ve Node.js üzerinde ortak çalışan Web Crypto SHA-256 yardımcıları.
 */
export async function sha256BytesHex(data: Uint8Array): Promise<string> {
  const buf = new Uint8Array(data.byteLength);
  buf.set(data);
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256TextHex(value: string): Promise<string> {
  return sha256BytesHex(new TextEncoder().encode(value));
}
