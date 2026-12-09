# ADR-010: Yetki Sistemi Seçimi (Özel RBAC vs Better Auth Admin Plugin) ve Veritabanı Taşınabilirlik Katmanı

- **Durum:** Kabul Edildi / Aşama 4
- **Tarih:** 2026-12-09
- **İlişkili Belgeler:** `ADR-003`, `ADR-009`, `docs/04_VERITABANI_SEMASI.md`

## 1. Better Auth Admin Plugin Değerlendirmesi ve Birincil Yetki Kaynağı

Resmî Better Auth Admin Plugin (`better-auth/plugins/admin`) incelenmiştir:
- Admin Plugin; `users` tablosuna `banned`, `banReason`, `banExpires`, `sessions` tablosuna `impersonatedBy` sütunları ekler ve `/api/auth/admin/*` uçları (`banUser`, `setRole`, `createUser`, `impersonateUser`) sunar.
- Ancak POK'un halihazırda tanımlı `roles` tablosu (`customer`, `support`, `admin`), `users.account_status` (`pending_email`, `active`, `suspended`, `deleted`), yasal saklama odaklı hesap yönetimi ve granüler izin matrisi (`support` personelinin yalnızca destek/randevu yönetip fiyat/ayar/rol değiştirememesi) bulunmaktadır.

**Karar:** İki ayrı rol sisteminin çakışmasını önlemek için **birincil yetki kaynağı olarak POK'un kendi `users.role` + `roles` + sunucu tarafı `rbac.ts` izin matrisi** seçilmiştir; Better Auth Admin Plugin etkinleştirilmemiştir.
- Her yönetici/destek route loader, action ve API isteğinde sunucu tarafı `requirePermission(request, permission)` denetimi zorunludur.
- İlk yönetici hesabı yalnızca kontrollü sunucu tarafı CLI/seed (`adminSeed.ts`) üzerinden idempotent biçimde oluşturulur; public kayıttan yönetici oluşturulamaz.
- `users.mfa_enabled` alanı yönetici MFA entegrasyonu için hazır tutulmuştur.

## 2. Veritabanı Taşınabilirliği (Yerel `better-sqlite3` -> Cloudflare D1)

- **Yerel Geliştirme:** `app/server/db/adapters/localSqlite.ts` içinde `drizzle-orm/better-sqlite3` kullanılır.
- **Üretim (Aşama 7):** Cloudflare Workers ortamında `better-sqlite3` kesinlikle import edilmeyecek; `drizzle-orm/d1` adaptörü aynı Drizzle şeması (`schema.ts`) ve SQL migration dosyaları (`drizzle/*.sql`) ile takılacaktır.
- **Repository Katmanı:** Tüm iş mantığı `app/server/repositories/` altındaki repository sınıfları üzerinden çalışır; hiçbir React Router rotası doğrudan `better-sqlite3` sorgusu çağırmaz.

### Atomiklik ve Transaction Farkları
| İşlem | Yerel SQLite (`better-sqlite3`) | Cloudflare D1 (`drizzle-orm/d1`) |
| :--- | :--- | :--- |
| Çok adımlı atomik işlem (müşteri no, sipariş snapshot, durum geçmişi) | `sqlite.transaction(...).immediate()` | `env.DB.batch([...])` (D1 `BEGIN/COMMIT` desteklemez) |
| Yabancı anahtarlar | `PRAGMA foreign_keys = ON` | Varsayılan açık |
| Migration uygulama | `drizzle-orm/better-sqlite3/migrator` | `wrangler d1 migrations apply` |
