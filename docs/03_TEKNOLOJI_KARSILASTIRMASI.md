# 03 — Teknoloji Karşılaştırması ve Araştırma Bulguları

**Son Güncelleme:** 9 Aralık 2026

Bu belge, Bölüm 3 kapsamında incelenen topluluk tartışmalarını, resmî doküman doğrulamalarını ve mimari karşılaştırmaları içerir. Her bulguda **resmî belge**, **topluluk görüşü** ve **güncellik** ayrımı açıkça yapılmıştır.

---

## 1. Cloudflare Hosting Modeli: Pages vs Workers Static Assets

| Kriter | Eski Cloudflare Pages | Workers + Static Assets (`@cloudflare/vite-plugin`) |
| :--- | :--- | :--- |
| **Resmî Durum (2025–2026)** | Mevcut projeler desteklenmeye devam ediyor; Cloudflare yeni full-stack projeleri Workers Static Assets'e yönlendiriyor | **Resmî birincil öneri**. `npm create cloudflare@latest -- --framework=react-router` doğrudan Workers + Static Assets üretir |
| **Vite Entegrasyonu** | Ayrı `functions/` dizini ve adaptör kısıtları | Vite Environment API üzerinden tek `vite build` ile client (`build/client`) + server (`build/server`) |
| **Gelişmiş Özellikler** | Cron Triggers yok, Durable Objects sınırlı/ayrı Worker gerektirir | Cron Triggers, Durable Objects, R2, D1, Email Sending aynı Worker içinde doğal çalışır |
| **POK İçin Karar** | Uygun değil (Cron ve bütünleşik Worker ihtiyacı var) | **Seçildi.** Tüm backend, statik dosyalar ve zamanlanmış görevler tek yapıda yönetilir |

*Kaynak türü:* Resmî dokümantasyon (`developers.cloudflare.com`, `github.com/cloudflare/templates`, `github.com/cloudflare/skills` içindeki `frameworks-on-cloudflare` rehberi) ve topluluk deneyimi.

---

## 2. Frontend ve Full-Stack Framework Karşılaştırması

POK.COM.TR hem **Google'da indekslenmesi gereken tanıtım/hizmet sayfalarına** hem de **yoğun etkileşimli, durum yönetimli 14 menülü Müşteri Paneli ve 21 menülü Yönetici Paneli**ne sahiptir.

### Karşılaştırılan 3 Alternatif

| Değerlendirme Boyutu | 1. React Router v8 + Cloudflare Vite Plugin | 2. React + Vite SPA + Ayrı Workers API (Hono) | 3. Astro + React Bileşenleri (Adalar) |
| :--- | :--- | :--- | :--- |
| **Sürüm & Güncellik** | **v8.x** (17 Haziran 2026'da yayımlandı; React 19.2.7+, Vite 7+, Node 22.22+, ESM-only, yerleşik Middleware) | Vite 7+ & Hono 4.x | Astro 5.x + `@astrojs/cloudflare` |
| **SEO & İlk Yükleme** | **Çok İyi:** Herkese açık sayfalar SSR veya build-time prerender ile tam HTML döner | **Zayıf (Varsayılan SPA):** Boş HTML döner; Googlebot JS çalıştırmaya bağımlı kalır, meta/OG dinamizmi zorlaşır | **Mükemmel:** Sıfır JS varsayılanı ile en yüksek Core Web Vitals |
| **Panel (Dashboard) UX** | **Mükemmel:** İç içe layout'lar, `loader`/`action` veri akışı, istemci gezinmesi, kalıcı UI durumu | **Çok İyi:** Saf SPA hissi; ancak SSR katmanı yok | **Zayıf / Anti-pattern:** 35 panel ekranı için sürekli `client:load` gerekir; adalar mimarisinin avantajı kaybolur |
| **Bakım Kolaylığı** | Tek proje, tek TypeScript sözleşmesi, tek deploy | İki ayrı uygulama/yönlendirme (CORS/proxy veya manuel bundle ayrımı) | İki zihinsel model (`.astro` + React `.tsx`); paylaşımlı UI ve auth durumu daha karmaşık |
| **Cloudflare Uyumu** | Resmî Cloudflare şablonu ve `wrangler deploy` otomatik algılama | Yüksek uyum, ancak SEO sayfaları için ek prerender/SSR kurulumu gerekir | Resmî Cloudflare adaptörü mevcut, ancak SSR panel için gereksiz karmaşıklık |

### Karar: **React Router v8 + `@cloudflare/vite-plugin`**
- **Neden Astro değil?** Toplulukta (`r/reactjs`, `Reactiflux`, Cloudflare geliştirici tartışmaları) genel mutabakat şudur: İçerik ağırlıklı pazarlama sitelerinde Astro üstündür; ancak yoğun tablo, form, takvim, canlı süre takibi ve çoklu rol paneli içeren uygulamalarda Astro içinde React adaları kurmak bakım yükünü artırır.
- **Neden saf SPA değil?** POK'un hizmet/paket sayfaları Türkiye yerel SEO rekabetindedir; SSR + statik prerender ile sunucudan tam HTML + yapısal veri (`Schema.org`) dönmek zorunludur.
- **Hono ile Tamamlayıcılık:** Webhook, R2 stream ve harici REST API uçları için React Router v8 içinden veya `/api/*` altında hafif Hono yönlendiricisi kullanılabilir.

---

## 3. Veritabanı ve ORM Karşılaştırması (Cloudflare D1)

| Konu | Resmî D1 Durumu | Topluluk Deneyimi & Riskler | POK Kararı |
| :--- | :--- | :--- | :--- |
| **D1 Mimari Sınırları** | SQLite tabanlı; FK varsayılan açık (`PRAGMA foreign_keys = ON`). `BEGIN/COMMIT/ROLLBACK` desteklenmez; `db.batch()` tek atomik işlemde çalışır | Çoklu şema değişikliğinde FK hatası almamak için migration'da `PRAGMA defer_foreign_keys = on` dikkatle kullanılmalı; toplu yazımlar `batch()` ile yapılmalı | **Drizzle ORM (`drizzle-orm/d1`) + `drizzle-kit` SQL migration'ları** |
| **Alternatifler (Kysely vs Ham SQL vs Prisma)** | D1 ham SQL en az soyutlama; Prisma D1 adaptörü ek çalışma zamanı ağırlığı getirir | Drizzle hafif bundle boyutu (~küçük CPU ayak izi), tip güvenli şema ve D1 `batch()` desteğiyle Cloudflare ekosisteminde öne çıkar | **Drizzle ORM seçildi**; kritik atomik slot/ödeme işlemlerinde `env.DB.batch()` doğrudan veya Drizzle batch ile kullanılacak |

---

## 4. Kimlik Doğrulama Alternatifleri (Better Auth vs Özel Auth)

| Kriter | Better Auth + Drizzle (D1) | Kendi Auth Katmanımız (Oslo / Arctic / WebCrypto) | Dış Sağlayıcı (Clerk / Auth0) |
| :--- | :--- | :--- | :--- |
| **Maliyet** | Ücretsiz (açık kaynak, kendi D1'imizde) | Ücretsiz (kendi D1'imizde) | Kullanıcı/MAU büyüdükçe ücretli; veri yurt dışında barınır (KVKK ek karmaşıklığı) |
| **Özellik Kapsamı** | E-posta doğrulama, şifre sıfırlama, oturum, MFA (TOTP), rol eklentileri yerleşik | Tüm güvenlik detayları sıfırdan yazılır ve test edilir | Hazır ama POK veritabanıyla çift senkronizasyon gerektirir |
| **Bilinen D1 / Workers Sorunları (Doğrulandı)** | 1. `@better-auth/cli` Drizzle+D1 ile runtime migration yapamaz; yerel SQLite üzerinden şema üretip `wrangler d1 migrations` ile basmak gerekir.<br>2. Varsayılan JS `scrypt` **Workers Free 10 ms CPU limitini aşabilmektedir**.<br>3. Global singleton auth instance Worker'da 33 sn donma/503 yaratabilir.<br>4. Drizzle işlem (transaction) varsayımı D1'de kırılabilir | Workers CPU ve D1 batch kısıtlarına göre sıfırdan optimize edilebilir | Harici ağ gecikmesi ve vendor lock-in |

### Karar ve Zorunlu Doğrulama Testi
- **Birincil Tercih:** **Better Auth** (per-request `createAuth(env)` fabrikası + `node:crypto` `scryptSync` özel şifre hashleyici + `drizzleAdapter` ile transaction-safe ayarlar).
- **Aşama 1 Kapısı (Go/No-Go Testi):** Better Auth + D1 + Drizzle kombinasyonu, **gerçek deploy edilmiş Cloudflare Workers Free ortamında** (yerel `wrangler dev` CPU limitini simüle etmez!) kayıt, e-posta doğrulama, giriş ve parola sıfırlama istekleriyle 10 ms CPU sınırına karşı test edilecektir. Eğer Free plan 10 ms sınırı `node:crypto.scryptSync` veya `PBKDF2` ile güvenle aşılamazsa:
  1. Ya Workers Paid plan ($5/ay — 30 sn varsayılan CPU) önerilecek,
  2. Ya da Better Auth içindeki oturum/kripto katmanı hafifletilmiş özel WebCrypto/PBKDF2+HMAC akışıyla (veya harici doğrulama mikroworker'ıyla değil, doğrudan güvenlik seviyesini düşürmeden Paid plan geçişiyle) çözülecektir. Güvenlikten ödün vererek düşük iterasyonlu zayıf hash **kesinlikle kullanılmayacaktır**.

---

## 5. Doğrulanan Kaynak Güvenilirlik Özeti

| Kaynak | Tür | Durum / Not |
| :--- | :--- | :--- |
| `developers.cloudflare.com` | Resmî Dokümantasyon | Free/Paid limitler, D1 batch, Email Sending `E_RECIPIENT_PLAN_RESTRICTED` doğrulandı |
| `reactrouter.com` / `remix.run` | Resmî Dokümantasyon | React Router v8 (17 Haziran 2026) ve Vite 7 / React 19 gereksinimleri doğrulandı |
| `orm.drizzle.team` / `sqlite.org` | Resmî Dokümantasyon | D1 `batch()`, FK pragma davranışı ve SQLite kısıtları doğrulandı |
| `better-auth.com` & GitHub Issues | Resmî + Topluluk Sorun Kayıtları | Workers CPU limit hatası (`Worker exceeded CPU time limit`), CLI migration kısıtı ve per-request instance çözümü doğrulandı |
| `developer.shopier.com` & Topluluk SDK'ları | Resmî + Topluluk SDK Karşılaştırması | PAT, OAuth, REST `/v1`, `Shopier-Signature` HMAC-SHA256, `Refunds` destekleniyor; **otomatik tekrarlayan kart çekimi (subscription) resmî satıcı API'sinde yok** (üçüncü taraf abonelik iddiaları elendi) |
| `developers.facebook.com` | Resmî Meta Dokümantasyonu | WhatsApp Coexistence (Business App v2.24.17+ + Cloud API) ve Ekim 2026 sonrası 1.000 ücretsiz servis mesajı / `+90` ücretlendirmesi doğrulandı |
