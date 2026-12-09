import { describe, expect, it } from "vitest";
import { resolveAuthSecret } from "~/server/auth/auth";
import { applyBaselineSecurityHeaders } from "~/server/services/security";

describe("Auth secret environment guard", () => {
  it("refuses the bundled development key in staging and production", () => {
    for (const stage of ["staging", "production"]) {
      expect(() => resolveAuthSecret(undefined, stage)).toThrow(/BETTER_AUTH_SECRET/);
      expect(() => resolveAuthSecret("short", stage)).toThrow(/32 karakter/);
      expect(resolveAuthSecret("a".repeat(32), stage)).toBe("a".repeat(32));
    }
  });

  it("keeps a local fallback only outside staging and production", () => {
    expect(resolveAuthSecret(undefined, "local")).toBeTruthy();
    expect(resolveAuthSecret("local-test-secret", "development")).toBe("local-test-secret");
  });

  it("sets privacy and transport headers for protected routes and server errors", () => {
    const privateHeaders = applyBaselineSecurityHeaders({}, "https://pok.com.tr/panel/odemeler");
    expect(privateHeaders.get("Strict-Transport-Security")).toBe("max-age=31536000");
    expect(privateHeaders.get("X-Content-Type-Options")).toBe("nosniff");
    expect(privateHeaders.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(privateHeaders.get("Cache-Control")).toContain("no-store");

    const publicHeaders = applyBaselineSecurityHeaders({}, "http://localhost:5173/");
    expect(publicHeaders.has("Strict-Transport-Security")).toBe(false);
    expect(publicHeaders.has("Cache-Control")).toBe(false);

    const errorHeaders = applyBaselineSecurityHeaders({}, "https://pok.com.tr/", { forceNoStore: true });
    expect(errorHeaders.get("Cache-Control")).toBe("no-store");
  });
});
