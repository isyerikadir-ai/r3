import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import routes from "~/routes";
import { loader as sitemapLoader } from "~/routes/sitemap.xml";
import { loader as robotsLoader } from "~/routes/robots.txt";
import { buildPageMeta, PUBLIC_INDEXABLE_ROUTES } from "~/lib/seo";

describe("POK Aşama 2 Tasarım Tokenları, Sitemap, Robots ve Rota Bütünlüğü", () => {
  it("tokens.css içinde zorunlu siyah-sarı renk paleti tanımlıdır", () => {
    const tokens = readFileSync(resolve(process.cwd(), "app/styles/tokens.css"), "utf8");
    expect(tokens).toContain("--color-background: #0B0B0B;");
    expect(tokens).toContain("--color-surface: #171717;");
    expect(tokens).toContain("--color-surface-elevated: #222222;");
    expect(tokens).toContain("--color-primary: #FFD400;");
    expect(tokens).toContain("--color-text: #FFFFFF;");
    expect(tokens).toContain("--color-text-muted: #A3A3A3;");
    expect(tokens).toContain("--color-border: #303030;");
  });

  it("route yapılandırması tanımlı tüm rotaları içerir", () => {
    expect(Array.isArray(routes)).toBe(true);
    expect(routes.length).toBeGreaterThanOrEqual(17);
  });

  it("sitemap.xml yalnızca 10 indekslenebilir herkese açık sayfayı içerir, panel ve auth yollarını hariç tutar", async () => {
    const res = sitemapLoader();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/xml");
    const xml = await res.text();
    for (const entry of PUBLIC_INDEXABLE_ROUTES) {
      const expectedLoc = `https://pok.com.tr${entry.path === "/" ? "" : entry.path}`;
      expect(xml).toContain(`<loc>${expectedLoc}</loc>`);
    }
    expect(xml).not.toContain("/panel");
    expect(xml).not.toContain("/yonetim");
    expect(xml).not.toContain("/giris");
    expect(xml).not.toContain("/kayit");
  });

  it("robots.txt özel panel/auth yollarını engeller ve sitemap referansı verir", async () => {
    const res = robotsLoader();
    expect(res.status).toBe(200);
    const txt = await res.text();
    expect(txt).toContain("Disallow: /panel/");
    expect(txt).toContain("Disallow: /yonetim/");
    expect(txt).toContain("Disallow: /giris");
    expect(txt).toContain("Disallow: /kayit");
    expect(txt).toContain("Sitemap: https://pok.com.tr/sitemap.xml");
  });

  it("protected/auth metadata routes are noindex even without worker headers", () => {
    for (const path of ["/panel", "/yonetim/musteriler", "/api/files/upload", "/giris", "/eposta-dogrula", "/destek-takip"]) {
      expect(buildPageMeta({ title: "Kontrol", description: "Test", path })).toContainEqual({
        name: "robots",
        content: "noindex, nofollow",
      });
    }
    expect(buildPageMeta({ title: "Ana Sayfa", description: "Public", path: "/" })).toContainEqual({
      name: "robots",
      content: "index, follow",
    });
  });
});
