# Cloudflare Rate Limiting, Turnstile Sertleştirme ve Staging Kontrol Listesi

Bu belge **POK.COM.TR** Aşama 7 güvenlik sertleştirmesini ve uzak Cloudflare staging testinden önce yapılacak adımları dokümante eder.

## 1. Rate Limiting Mimarisi (Bölgesel Yaklaşık Limit vs Küresel Katı Limit)

| Yaklaşım | Tutarlılık Kapsamı | Maliyet / Limit Etkisi | POK Durumu |
| :--- | :--- | :--- | :--- |
| **`InMemoryRateLimiter`** (süreli temizlemeli + max 10.000 kova) | Tek Worker isolate RAM | D1 yazma harcamaz, ancak isolate'lar/bölgeler arası paylaşılmaz | Yalnızca izole birim testleri / Worker dışı son çare yedek |
| **Cloudflare Rate Limiting Binding** | Bölgesel (PoP/Colocation bazlı), yaklaşık | Workers Free/Paid kapsamında kullanılabilir; D1 satır yazma kotasından yemez | Düşük gecikmeli ek PoP savunması için uygundur; küresel tekil doğruluk garantisi vermez |
| **`PersistentAdapterRateLimiter` (D1 `rate_limit_buckets`)** | Tüm Worker isolate'ları ve bölgeler arasında tekil D1 SQLite Durable Object serileştirmesi (`INSERT ... ON CONFLICT ... RETURNING`) | D1 Free günlük `100.000` satır yazma kotasını kullanır | **Aktif (Aşama 7):** Giriş (`login:<ip>`, `login-acct:<emailHash>`), kayıt (`register:<ip>`), parola sıfırlama (`forgot:<ip>`, `forgot-acct:<emailHash>`) ve misafir formu (`public-inquiry:<ip>`) için ayrı kovalarda aktif |
| **Durable Objects Tabanlı Rate Limiter** | Anahtar (IP/hesap) bazlı katı küresel tekil nesne | Yüksek trafikte DO faturalandırması / Paid plan değerlendirmesi gerekir | D1 yazma kotası dolarsa veya yoğun trafikte milisaniyelik küresel kilit gerekirse geçiş için planlı |

Süresi dolan `rate_limit_buckets` kayıtları olasılıklı/periyodik `DELETE FROM rate_limit_buckets WHERE reset_at_ms < ?` ile temizlenir; `InMemoryRateLimiter` tarafında da hem TTL temizliği hem üst sınır (`10.000` kova) bulunur.

## 2. Turnstile Doğrulama Kuralları

1. **Sunucu Tarafı `action` ve `hostname` Doğrulaması:**
   - İletişim (`/iletisim` -> `public_inquiry`), kayıt (`/kayit` -> `register`), giriş (`/giris` -> `login`) ve şifre sıfırlama (`/sifremi-unuttum` -> `password_reset`) aksiyonları beklenen `action` değerini sunucu tarafında belirler; istemci verisine güvenilmez.
   - `siteverify` yanıtındaki `hostname` alanı, isteğin `URL` host adı ve `TURNSTILE_ALLOWED_HOSTNAMES` (`pok.com.tr,pok-com-tr-staging.workers.dev,localhost`) listesiyle karşılaştırılır.
2. **D1 Üzerinde Tekil SHA-256 Tekrar Kullanım Engeli (`turnstile_used_tokens`):**
   - Her tokenın ham hâli yerine yalnızca `SHA-256` özeti (`token_hash PRIMARY KEY`) D1 üzerinde tekil kilitlenir.
   - Eşzamanlı aynı tokenla gelen iki `POST` isteğinden yalnızca ilki `INSERT` kilidini alır; ikincisi `PRIMARY KEY` çakışması nedeniyle reddedilir.
   - Ham token hiçbir zaman D1'e veya loglara yazılmaz; süresi geçmiş (`expires_at_ms <= now`) hash kayıtları temizlenir.
3. **Staging ve Production'da Fail-Closed Davranış:**
   - `wrangler.jsonc` ve `cloudflare.config.ts` içinde `POK_TURNSTILE_ENFORCE` değeri `"true"` olarak tanımlıdır.
   - `POK_STAGE` değeri `staging` veya `production` iken `TURNSTILE_SECRET_KEY` eksikse doğrulama **sessizce geçilmez**, işlem reddedilir.

## 3. Diğer Bilgisayarda Gerçek Cloudflare Staging Kontrol Listesi

> **Uyarı:** `wrangler.jsonc` ve `cloudflare.config.ts` içindeki `00000000-0000-0000-0000-000000000000` değeri geçici yer tutucudur. Gerçek `pok-staging` D1 veritabanı oluşturulup gerçek `database_id` yazılmadan uzak deployment yapılmamalıdır.

1. Kodu çekin ve bağımlılıkları kurun:
   `git pull --ff-only origin main && npm ci`
2. Cloudflare hesabına giriş yapın:
   `npx wrangler login && npx wrangler whoami`
3. Ayrı staging D1 (`pok-staging`) ve R2 (`pok-staging-private`) oluşturun; gerçek D1 UUID'sini `wrangler.jsonc` ve `cloudflare.config.ts` dosyasına girin (üretim `pok.com.tr` DNS/DB kayıtlarına dokunmayın).
4. Staging Worker için Turnstile & auth sırlarını (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `TURNSTILE_SECRET_KEY`, `TURNSTILE_SITE_KEY`) `.dev.vars` veya staging Workers Secrets ile tanımlayın.
5. Uzak staging D1 migration'larını uygulayın:
   `npx wrangler d1 migrations apply pok-staging --remote`
6. Kayıt, e-posta doğrulama, giriş ve oturum kontrolü için **`$workers.cpuTimeMs`** değerini ölçüp `wallTimeMs` ile karşılaştırın (Workers Free CPU sınırı: **10 ms**).
