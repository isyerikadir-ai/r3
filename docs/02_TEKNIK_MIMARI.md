# 02 — Teknik Mimari Şartnamesi (POK.COM.TR)

**Son Güncelleme:** 9 Aralık 2026
**Hedef Platform:** Cloudflare (`Workers`, `Static Assets`, `D1`, `R2`, `Email Sending`, `Turnstile`, `Cron Triggers`)

---

## 1. Mimari Özet ve Seçilen Yığın

| Katman | Seçilen Teknoloji | Gerekçe |
| :--- | :--- | :--- |
| **Runtime & Barındırma** | Cloudflare Workers + Workers Static Assets | Cloudflare'ın yeni projeler için önerdiği birincil model; eski Pages yerine tek Worker + statik CDN önbelleği sunar |
| **Frontend & SSR Framework** | React 19.2+ / React Router v8 + TypeScript + `@cloudflare/vite-plugin` | Herkese açık sayfalar için SSR + statik prerender SEO; müşteri/yönetici panelleri için zengin SPA etkileşimi |
| **Stil & UI** | Tailwind CSS + erişilebilir bileşen primitifleri (örn. Radix / shadcn uyumlu) | Tutarlı kurumsal tasarım sistemi, mobil uyumluluk, düşük JS yükü |
| **API Katmanı** | React Router v8 Server Loaders/Actions + Hono (veya yapılandırılmış `/api/*` Worker alt yönlendiricisi) | Webhook, dosya indirme/yükleme ve REST JSON uçları için temiz OpenAPI/Zod doğrulamalı katman |
| **Veritabanı & ORM** | Cloudflare D1 (SQLite) + Drizzle ORM | İlişkisel veri bütünlüğü, FK desteği, `db.batch()` atomik işlemler, tip güvenli şema |
| **Kimlik Doğrulama** | Better Auth (per-request `createAuth(env)` + `node:crypto` `scryptSync` özelleştirmesi) + Drizzle adaptörü | E-posta doğrulama, şifre sıfırlama, oturum, rol/MFA altyapısı (Aşama 1'de Workers Free 10ms CPU testi zorunlu) |
| **Nesne Depolama** | Cloudflare R2 (Private Bucket) | 10 GB ücretsiz depolama, 0 egress ücreti, Worker üzerinden sahiplik doğrulamalı dosya akışı |
| **E-posta** | Soyutlanmış `EmailService` (`CloudflareEmailProvider` + değiştirilebilir harici adaptör) | Free planda doğrulanmış adres kısıtı nedeniyle üretim için Workers Paid veya harici SMTP/HTTP sağlayıcıya esnek geçiş |
| **Bot Koruması** | Cloudflare Turnstile | Ücretsiz sınırsız doğrulama, kayıt/giriş/iletişim/brief formlarında bot engeli |
| **Zamanlanmış İşler** | Cloudflare Workers Cron Triggers (Free planda en fazla 5 adet) | Süresi dolmuş geçici slot kilitlerini temizleme, randevu hatırlatma, bekleyen Shopier sipariş kontrolü |

---

## 2. Sistem Bileşen Diyagramı

```mermaid
flowchart TB
    User["Müşteri / Ziyaretçi / Yönetici Tarayıcısı"]
    Shopier["Shopier Ödeme & Webhook"]
    WhatsApp["WhatsApp Business (Faz 1 Manuel / Faz 2 Cloud API)"]

    subgraph CF["Cloudflare Edge (pok.com.tr)"]
        WAF["Cloudflare DNS + SSL + WAF + Turnstile"]
        Assets["Workers Static Assets (JS/CSS/Görseller CDN)"]
        Worker["Cloudflare Worker (React Router v8 SSR + API)"]
        D1[("Cloudflare D1 (SQLite)")]
        R2[("Cloudflare R2 (Private Bucket)")]
        Cron["Cron Triggers (Süre Temizliği / Hatırlatma)"]
        Email["Email Sending / Harici E-posta Servisi"]
    end

    User -->|HTTPS| WAF
    WAF -->|Statik Dosyalar| Assets
    WAF -->|SSR & API İstekleri| Worker
    Shopier -->|Webhook / Callback| Worker
    Worker -->|Drizzle ORM / batch| D1
    Worker -->|Sahiplik Kontrollü Stream| R2
    Worker -->|API Recheck| Shopier
    Worker -->|Soyutlanmış Arayüz| Email
    Cron -->|Zamanlanmış Tetik| Worker
    WhatsApp -.->|Faz 1 Yönetici Kaydı| Worker
```

---

## 3. Modüler Monolit Katman Mimarisi (Cloudflare Workers İçi)

Gereksiz mikroservis karmaşıklığı ve ekstra Workers maliyeti yaratmamak için proje tek bir **Modüler Monolit Worker** içinde katmanlı olarak tasarlanır:

1. **Presentation Layer (`app/routes/`):**
   - `public/`: SEO odaklı SSR / prerender sayfalar (`/` , `/hizmetler`, `/paketler`, `/yasal/*`).
   - `auth/`: Giriş, kayıt, doğrulama, şifre sıfırlama (`X-Robots-Tag: noindex, nofollow`).
   - `panel/`: Müşteri paneli (14 menü modülü).
   - `admin/`: Yönetici paneli (21 menü modülü, MFA zorunlu).
2. **API & Webhook Layer (`app/server/api/`):**
   - `/api/auth/*`: Better Auth işleyicisi.
   - `/api/webhooks/shopier`: İmza doğrulamalı + idempotent sipariş işleyicisi.
   - `/api/files/*`: Yetkilendirme + magic-byte doğrulamalı R2 yükleme/indirme.
   - `/api/appointments/*`: Slot listeleme, geçici kilitleme ve atomik rezervasyon.
3. **Domain / Service Layer (`app/server/services/`):**
   - `CustomerService` (`M-100001` atomik sıra üretimi)
   - `OrderService` & `ShopierService`
   - `ProjectService` (Brief ve 12 adımlı durum makinesi)
   - `TicketService` & `SupportMinutesService` (120 dk hesaplama + ledger)
   - `AppointmentService` (Çift rezervasyon engelleyici)
   - `EmailService` (Sağlayıcıdan bağımsız arayüz)
   - `AuditService` (Değiştirilemez işlem ve güvenlik kayıtları)
4. **Data Access Layer (`app/server/db/`):**
   - Drizzle ORM şemaları, D1 `batch()` yardımcıları, indeksli sorgular.

---

## 4. Cloudflare Workers Runtime Kısıtlarına Uyum Kuralları

Resmî Cloudflare dokümantasyonu ve topluluk bulguları doğrultusunda aşağıdaki mimari kurallar zorunludur:

1. **Global Singleton Yasağı:** `env.DB` (D1 binding) ve `env.R2` yalnızca istek bağlamında geçerlidir. Drizzle ve Better Auth örnekleri global modül seviyesinde değil, istek başına `createDb(env.DB)` ve `createAuth(env)` fabrikalarıyla oluşturulur (33 sn askıda kalma / `503` hatasını önlemek için).
2. **`nodejs_compat` Uyumluluğu:** `wrangler.jsonc` içinde `compatibility_flags: ["nodejs_compat"]` ve güncel `compatibility_date` tanımlanır.
3. **CPU Süresi Bütçesi (Free Plan: 10 ms):**
   - Ağ I/O (D1, R2, `fetch`) CPU süresine sayılmaz; kriptografik işlemler (parola hashleme, HMAC, JWT) ve büyük JSON/SSR render CPU süresine sayılır.
   - Better Auth'ın saf JS `scrypt` varsayılanı Workers Free 10 ms limitini aşabilmektedir. Bu nedenle native `node:crypto` `scryptSync` özelleştirmesi kullanılacak ve Aşama 1'de gerçek deploy edilmiş Free Worker üzerinde yük testiyle doğrulanacaktır.
4. **D1 Transaction Kısıtı:** D1'de `BEGIN` / `COMMIT` / `ROLLBACK` SQL komutları doğrudan kullanılmaz. Çok adımlı atomik işlemler yalnızca `env.DB.batch([...])` ile yürütülür.
5. **Arka Plan İşleri:** Yanıt döndükten sonra devam edecek bildirim/log yazımları mutlaka `ctx.waitUntil(...)` içine alınır.
6. **Durable Objects Kullanmama Gerekçesi (İlk Sürüm):** Sabit 30 dakikalık slotlar + `UNIQUE(slot_start_utc)` kısıtı + D1 `batch()` atomik kilitlemesi yeterli tutarlılığı sağlar. Yalnızca ileride canlı WebSocket/saniyelik sayaç senkronizasyonu veya yüksek eşzamanlılık gerekirse SQLite-backed Durable Objects devreye alınacaktır.

---

## 5. Çoklu Ortam İzolasyonu (Dev / Staging / Production)

| Ortam | Alan Adı / URL | D1 Veritabanı | R2 Bucket | E-posta Davranışı | Secrets |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Development** | `localhost:5173` (Miniflare / workerd) | Yerel SQLite (`.wrangler/state`) | Yerel R2 emülasyonu | Konsol / Test yakalayıcı veya doğrulanmış test adresi | `.dev.vars` (Git dışı) |
| **Staging** | `staging.pok.com.tr` (veya `workers.dev` koruma altında) | `pok-db-staging` | `pok-files-staging` | Yalnızca doğrulanmış test alıcıları | `wrangler secret --env staging` |
| **Production** | `pok.com.tr` (`www` -> apex yönlendirmesi) | `pok-db-prod` | `pok-files-prod` | Doğrulanmış domain üzerinden üretim sağlayıcısı | `wrangler secret --env production` |

**Kesin Kural:** Hiçbir ortamın gizli anahtarı (`BETTER_AUTH_SECRET`, `SHOPIER_API_KEY`, `SHOPIER_API_SECRET`, `SHOPIER_PAT`, `SHOPIER_WEBHOOK_SECRET`, `TURNSTILE_SECRET_KEY`) repoya, `wrangler.jsonc` düz metnine veya istemci koduna yazılmaz.
