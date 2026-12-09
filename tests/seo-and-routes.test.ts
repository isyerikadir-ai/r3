import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import routes from "~/routes";

describe("POK Aşama 1 Tasarım Tokenları ve Rota Bütünlüğü", () => {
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
    expect(routes.length).toBeGreaterThanOrEqual(15);
  });
});
