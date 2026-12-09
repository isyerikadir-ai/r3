# ADR-001: Cloudflare Workers + Static Assets Seçimi (Pages Yerine)

- **Durum:** Önerilen / Aşama 0
- **Tarih:** 2026-12-09
- **Bağlam:** POK.COM.TR hem statik varlıkları hem SSR sayfaları hem API uçlarını hem de Cron Triggers görevlerini barındıracaktır.
- **Karar:** Eski Cloudflare Pages yerine **Cloudflare Workers + Workers Static Assets (`@cloudflare/vite-plugin`)** kullanılacaktır.
- **Gerekçe:** Cloudflare resmî dokümantasyonu yeni projeleri Workers Static Assets modeline yönlendirmektedir; Cron Triggers, D1, R2 ve Email Sending doğrudan aynı Worker içinde çalışır; Vite Environment API ile tek bir `vite build` / `wrangler deploy` hattı sunar.
- **Sonuçlar:** Tek `wrangler.jsonc` üzerinden Dev/Staging/Prod ortamları izole yönetilir.
