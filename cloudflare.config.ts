import { bindings, defineConfig } from "@cloudflare/config/public";
import * as entrypoint from "./workers/app.ts" with { type: "cf-worker" };

/**
 * Cloudflare Vite Plugin (`@cloudflare/vite-plugin` v2) staging yapılandırması.
 * Önemli: Bu aşamada yalnızca ayrı staging/test Worker (`workers.dev`) ve
 * `pok-staging` / `pok-staging-private` kaynakları hedeflenir. `pok.com.tr` canlı
 * alan adı yönlendirmesi veya üretim D1/DNS değişiklikleri bu dosyada yer almaz.
 */
export default defineConfig({
  worker: {
    name: "pok-com-tr-staging",
    compatibilityDate: "2026-12-09",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint,
    observability: {
      enabled: true,
    },
    env: {
      DB: bindings.d1({ name: "pok-staging", id: "00000000-0000-0000-0000-000000000000" }),
      FILES: bindings.r2({ name: "pok-staging-private" }),
      EMAIL: bindings.sendEmail(),
      POK_STAGE: bindings.text("staging"),
      POK_EMAIL_MODE: bindings.text("cloudflare-free-restricted"),
      CLOUDFLARE_EMAIL_FROM: bindings.text(""),
      CLOUDFLARE_EMAIL_VERIFIED_RECIPIENTS: bindings.text(""),
      TURNSTILE_SITE_KEY: bindings.text(""),
      POK_TURNSTILE_ENFORCE: bindings.text("false"),
      R2_MAX_UPLOAD_BYTES: bindings.text("5242880"),
      SHOPIER_WEBHOOK_ENFORCE_HTTPS: bindings.text("true"),
      SHOPIER_API_BASE_URL: bindings.text("https://api.shopier.com/v1"),
      BETTER_AUTH_SECRET: bindings.secret(),
      BETTER_AUTH_URL: bindings.secret(),
      TURNSTILE_SECRET_KEY: bindings.secret(),
      SHOPIER_PAT: bindings.secret(),
      SHOPIER_WEBHOOK_TOKEN: bindings.secret(),
    },
  },
});
