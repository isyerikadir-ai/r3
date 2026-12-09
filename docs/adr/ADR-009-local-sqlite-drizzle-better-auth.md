# ADR-009: Yerel Kalıcı SQLite (`better-sqlite3`), Drizzle Migration ve Better Auth Varsayılan Parola Stratejisi

- **Durum:** Kabul Edildi / Aşama 3
- **Tarih:** 2026-12-09
- **İlişkili Belgeler:** `docs/04_VERITABANI_SEMASI.md`, `ADR-003`, `ADR-008`

## Bağlam
Aşama 3 kapsamında gerçek üyelik, tek kullanımlık e-posta doğrulama, şifre sıfırlama, oturum yönetimi ve atomik `M-100001` müşteri numarası üretimi gereklidir; ancak Cloudflare Workers ve D1 kurulumu plan gereği Aşama 7'ye bırakılmıştır.

## Kararlar

### 1. Yerel Kalıcı Veritabanı: `better-sqlite3` + Drizzle SQLite Migration
- Yerel kalıcı depolama için `better-sqlite3` ve `drizzle-orm/better-sqlite3` seçilmiştir (`./data/pok.local.sqlite`, Git dışı).
- Şema ve `drizzle-kit generate` ile üretilen SQL migration dosyaları standart SQLite lehçesindedir; böylece Aşama 7'de `wrangler d1 migrations apply` ile Cloudflare D1'e birebir taşınabilir.
- Alternatif olarak erken D1/Miniflare bağımlılığı eklemek yerine standart SQLite kullanılması, Aşama 3'ü Cloudflare'dan bağımsız ve yüksek hızda test edilebilir kılar.

### 2. Parola Hashleme: Better Auth Yerleşik `scrypt` (Özel `scryptSync` Geçersiz Kılmasız)
- Better Auth v1.7.30'un yerleşik resmi `scrypt` parola hashleme yöntemi değiştirilmeden kullanılmıştır.
- Aşama 7'de Cloudflare Workers ortamına geçiş sırasında Workers Free 10 ms CPU limiti altında gerçek çalışma testi yapılacak; yalnızca ölçümle kanıtlanan bir CPU sınırı aşımı görülürse Workers Paid ($5/ay) veya resmi destekli alternatif değerlendirilecektir.

### 3. Atomik Müşteri Numarası ve Yarış Koşulu (Race Condition) Koruması
- E-posta doğrulaması tamamlandığında müşteri numarası (`M-100001`) `customer_sequences` tablosu üzerinden üretilir.
- Yerel SQLite'ta `sqlite.transaction(...).immediate()` (yazma kilidi baştan alınarak) ile `current_val` atomik olarak artırılır ve aynı işlem içinde `customers` tablosuna `UNIQUE(user_id)` ve `UNIQUE(customer_code)` kısıtlarıyla yazılır.
- Böylece aynı anda doğrulanmaya çalışılan iki kayıt aynı numarayı asla alamaz. Aşama 7'de Cloudflare D1'e geçildiğinde aynı akış `env.DB.batch([...])` atomik sırasına eşlenecektir.

### 4. Tek Kullanımlık ve Hash'lenmiş Doğrulama Tokenları
- `verification_tokens` tablosunda açık token yerine `SHA-256` hash değerleri (`storeIdentifier: "hashed"` ve e-posta doğrulama için `email-verify:<sha256>`) ve `used_at` alanı tutulur.
- E-posta doğrulama bağlantısı kullanıldığında `used_at` atomik olarak işaretlenir; süresi dolan veya ikinci kez kullanılan bağlantı kesin olarak reddedilir.
