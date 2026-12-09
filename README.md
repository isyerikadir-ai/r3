# POK.COM.TR — Web Tasarım, Kurulum ve Uzaktan Teknik Destek Platformu

Bu depo, **POK.COM.TR** platformunun teknik şartnamelerini, mimari karar kayıtlarını (ADR) ve React Router v8 + TypeScript + Tailwind CSS v4 tabanlı yerel uygulamasını içerir.

## Mevcut Durum: Aşama 7 (Cloudflare Workers, D1, R2, Email Sending ve Turnstile Staging Adaptasyonu)

> **Not:** Cloudflare Workers (`@cloudflare/vite-plugin` + `cloudflare.config.ts` + `wrangler.jsonc`), `D1DatabaseAdapter` (`batch()` atomikliği + `appointment_slot_locks` 30 dk sabit grid kilidi + `rate_limit_buckets` + `turnstile_used_tokens` + `0000`–`0005` migration'ları = **40 tablo**), `R2PrivateStorageAdapter` (`private_files`, magic-byte + IDOR koruması), `CloudflareEmailProvider` (Free plan doğrulanmış alıcı kısıtı) ve sıkı `CloudflareTurnstileVerifier` (`action`, `hostname`, D1 SHA-256 replay engeli, staging/production fail-closed) eklendi. Uzak staging D1/R2 oluşturma ve `$workers.cpuTimeMs` CPU ölçümü henüz kimliği doğrulanmış Cloudflare hesabıyla yapılmamıştır; `pok.com.tr` canlı alan adı, DNS/MX/SPF/DKIM/DMARC ve üretim D1 geçişi kapalıdır.

## Yerel Geliştirme ve Doğrulama Komutları

Gereksinim: **Node.js >= 22.22.0** (geliştirme ortamında `v24.24.0` kullanılmaktadır).

```bash
# Bağımlılıkları yükle
npm install

# İsteğe bağlı: .env.example ve .dev.vars.example kopyala (gerçek sırları asla Git'e ekleme)
cp .env.example .env
cp .dev.vars.example .dev.vars

# Yerel Cloudflare D1 (pok-staging) üzerine 0000–0005 migration'larını uygula
npx wrangler d1 migrations apply pok-staging --local

# Workers geliştirme sunucusunu başlat (Vite + @cloudflare/vite-plugin)
npm run dev

# Veritabanı şema migration üretimi (şema değiştiğinde)
npx drizzle-kit generate

# Tip kontrolü, lint, testler (Miniflare D1 & R2 dahil) ve Worker derlemesi
npm run typecheck
npm run lint
npx vitest run
npm run build
```

> **Yerel E-posta Önizlemesi:** Geliştirme ortamında doğrulama ve şifre sıfırlama bağlantıları üretim API yanıtlarına veya normal tarayıcı ekranlarına yazılmaz; sunucu geliştirme konsoluna ve Git dışı `.local-mail/outbox.json` dosyasına yönlendirilir.

## Proje Yapısı

- `app/styles/tokens.css` & `app/app.css` — Siyah-sarı (`#0B0B0B`, `#171717`, `#222222`, `#FFD400`) tasarım tokenları
- `app/server/db/` & `drizzle/` — `IDatabaseAdapter` portu, izole yerel adaptör (`app/server/db/adapters/localSqlite.ts`), 32 tablolu D1 uyumlu Drizzle şeması ve eklemeli SQL migration dosyaları (`0000_...`, `0001_...`)
- `app/server/repositories/` — Müşteri, paket/fiyat snapshot, sipariş/Shopier doğrulama, web tasarım projesi, destek talepleri/misafir talepleri, randevu takvimi, 120 dk destek sayacı, sistem ayarları ve dashboard/audit repository katmanı
- `app/server/auth/` & `app/server/services/` — Better Auth yapılandırması, tekil RBAC otoritesi (`rbac.ts`), kontrollü admin bootstrap (`adminSeed.ts`), `EmailService`, atomik `M-100001` üretici ve güvenlik yardımcıları
- `app/components/ui/` — Ortak tasarım sistemi bileşenleri
- `app/components/layout/` — `Header`, `Navigation`, `Footer`, `PublicLayout`, `ResponsiveSidebar`, `DashboardLayout`
- `app/routes/` — Herkese açık sayfalar, `/kayit`, `/giris`, `/eposta-dogrula`, `/sifremi-unuttum`, `/sifre-sifirla`, oturum korumalı `/panel/*` ve rol kontrollü `/yonetim/*`
- `tests/` — Vitest tasarım sistemi, SEO/sitemap ve 20 senaryolu üyelik/güvenlik/kalıcılık testleri

## Doküman Dizini (`docs/`)

1. [01_PROJE_GEREKSINIMLERI.md](docs/01_PROJE_GEREKSINIMLERI.md)
2. [02_TEKNIK_MIMARI.md](docs/02_TEKNIK_MIMARI.md)
3. [03_TEKNOLOJI_KARSILASTIRMASI.md](docs/03_TEKNOLOJI_KARSILASTIRMASI.md)
4. [04_VERITABANI_SEMASI.md](docs/04_VERITABANI_SEMASI.md)
5. [05_API_TASARIMI.md](docs/05_API_TASARIMI.md)
6. [06_GUVENLIK_SARTNAMESI.md](docs/06_GUVENLIK_SARTNAMESI.md)
7. [07_UI_UX_SARTNAMESI.md](docs/07_UI_UX_SARTNAMESI.md)
8. [08_SHOPIER_ENTEGRASYONU.md](docs/08_SHOPIER_ENTEGRASYONU.md)
9. [09_DESTEK_VE_RANDEVU.md](docs/09_DESTEK_VE_RANDEVU.md)
10. [10_TEST_PLANI.md](docs/10_TEST_PLANI.md)
11. [11_MALIYET_VE_LIMITLER.md](docs/11_MALIYET_VE_LIMITLER.md)
12. [12_HUKUKI_UYUM_NOTLARI.md](docs/12_HUKUKI_UYUM_NOTLARI.md)
13. [13_GELISTIRME_YOL_HARITASI.md](docs/13_GELISTIRME_YOL_HARITASI.md)

## Mimari Karar Kayıtları (`docs/adr/`)

- [ADR-001](docs/adr/ADR-001-cloudflare-workers-static-assets.md) — Workers Static Assets seçimi
- [ADR-002](docs/adr/ADR-002-react-router-v8-ssr.md) — React Router v8 + Cloudflare Vite Plugin seçimi
- [ADR-003](docs/adr/ADR-003-d1-drizzle-better-auth.md) — D1 + Drizzle ORM + Better Auth
- [ADR-004](docs/adr/ADR-004-appointment-double-booking-prevention.md) — Çift rezervasyon engeli
- [ADR-005](docs/adr/ADR-005-email-sending-abstraction.md) — E-posta sağlayıcı soyutlaması
- [ADR-006](docs/adr/ADR-006-shopier-manual-renewal-and-server-verification.md) — Shopier sunucu doğrulaması ve yenileme
- [ADR-007](docs/adr/ADR-007-black-yellow-design-system.md) — Siyah-sarı tasarım kimliği
- [ADR-008](docs/adr/ADR-008-local-first-development-and-service-abstraction.md) — Yerel öncelikli geliştirme sırası
- [ADR-009](docs/adr/ADR-009-local-sqlite-drizzle-better-auth.md) — Yerel SQLite + Drizzle + Better Auth uyumluluğu
- [ADR-010](docs/adr/ADR-010-rbac-vs-better-auth-admin-and-db-portability.md) — Tekil RBAC otoritesi ve D1 veritabanı taşınabilirliği
