import { cloudflare } from "@cloudflare/vite-plugin";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const currentDir = dirname(fileURLToPath(import.meta.url));

/**
 * Üretim Cloudflare Worker (`ssr` ortamı) derlenirken `better-sqlite3`, `node:fs` ve `node:path`
 * bağımlılıklarını içeren yerel Node adaptörünün Worker paketine dahil edilmesini engeller.
 */
function excludeNodeOnlyAdaptersFromWorker(): Plugin {
  const workerStubPath = resolve(currentDir, "app/server/runtime/localFallback.worker.ts");
  return {
    name: "pok-worker-exclude-node-adapters",
    enforce: "pre",
    resolveId(source) {
      if (this.environment?.name !== "ssr") return null;
      if (
        source === "~/server/runtime/localFallback" ||
        source.endsWith("/server/runtime/localFallback") ||
        source.endsWith("/server/runtime/localFallback.ts") ||
        source.endsWith("/server/runtime/localFallback.node")
      ) {
        return workerStubPath;
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [
    excludeNodeOnlyAdaptersFromWorker(),
    cloudflare({
      viteEnvironment: { name: "ssr" },
      types: { generate: false },
    }),
    tailwindcss(),
    reactRouter(),
  ],
  resolve: {
    tsconfigPaths: true,
  },
});
