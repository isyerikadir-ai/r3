# 04 — Veritabanı Şeması ve D1 Mimarisi

**Veritabanı Motoru:** Cloudflare D1 (SQLite)
**ORM:** Drizzle ORM (`sqliteTable`)
**Zaman Saklama Kuralı:** Tüm tarih/saat kolonları **UTC ISO-8601 metin** veya **Unix epoch milisaniye (`integer`)** olarak saklanır; arayüzde `Europe/Istanbul` saat dilimine dönüştürülür. (Sorgu ve indeks tutarlılığı için tüm zaman damgalarında **Unix epoch milisaniye `integer`** önerilir; takvim günleri `YYYY-MM-DD` metin olarak tutulabilir).

---

## 1. Tasarım İlkeleri

1. **Veri İzolasyonu:** Tüm müşteri kaynaklı tablolarda `customer_id` yabancı anahtarı bulunur; API katmanı oturum sahibinin `customer_id` değeriyle filtreleme yapar.
2. **İç ve Dış Kimlik Ayrımı:**
   - İç birincil anahtarlar (`id`): Tahmin edilemeyen `TEXT` UUID (`crypto.randomUUID()`).
   - Harici okunabilir kodlar (`customer_code`: `M-100001`, `order_code`: `ORD-2026-000001`, `ticket_code`: `T-2026-000001`): Sıralı sayaç tablosu (`sequences`) üzerinden atomik `db.batch()` ile üretilir; hiçbir zaman yetkilendirme anahtarı olarak kullanılmaz.
3. **Açık Parola Yasağı:** Müşterinin hosting, alan adı ve e-posta parolaları hiçbir tabloda **saklanmaz**.
4. **Değiştirilebilir İş Kuralları:** Fiyatlar, sayfa sayıları, revizyon hakları, çalışma saatleri ve dakika devir politikaları tablolarda tutulur.

---

## 2. Varlık-İlişki Özeti (ER Diyagramı)

```mermaid
erDiagram
    users ||--o| customers : "1-1 profil"
    users ||--o{ sessions : "oturumlar"
    users ||--o{ user_roles : "yetkiler"
    roles ||--o{ user_roles : "tanım"
    customers ||--o{ shopier_orders : "sipariş verir"
    service_products ||--o{ shopier_orders : "ürün"
    shopier_orders ||--o{ payments : "ödeme"
    payments ||--o{ refunds : "iade"
    customers ||--o{ subscriptions : "destek dönemi"
    subscriptions ||--o{ support_entitlements : "120 dk hak"
    shopier_orders ||--o| projects : "web projesi"
    projects ||--o| project_briefs : "brief"
    projects ||--o{ revisions : "revizyon"
    customers ||--o{ support_tickets : "talep"
    support_tickets ||--o{ ticket_messages : "mesajlar"
    customers ||--o{ appointments : "randevu"
    appointment_slots ||--o| appointments : "atomik kilit"
    support_tickets ||--o{ support_sessions : "AnyDesk/WA oturumu"
    support_entitlements ||--o{ support_usage : "dakika düşümü"
```

---

## 3. Tablo Kataloğu (31 Tablo)

> İstenen minimum 30 tablo + atomik numara üretimi için `sequences` tablosu aşağıda tanımlanmıştır.

### A. Kimlik, Müşteri ve Yetkilendirme

| Tablo | Amaç | Kritik Alanlar | Unique / Index |
| :--- | :--- | :--- | :--- |
| `users` | Better Auth temel kullanıcı hesabı | `id (PK)`, `email`, `email_verified (bool/int)`, `password_hash`, `first_name`, `last_name`, `mfa_enabled`, `mfa_secret_enc`, `status`, `created_at`, `updated_at` | `UNIQUE(email)` |
| `customers` | Müşteri profili ve müşteri no | `id (PK)`, `user_id (FK->users.id)`, `customer_code` (`M-100001`), `phone_e164`, `company_name`, `tax_office`, `tax_or_tc_masked`, `billing_address`, `notes_admin`, `created_at` | `UNIQUE(user_id)`, `UNIQUE(customer_code)`, `INDEX(phone_e164)` |
| `sessions` | Oturum kayıtları | `id (PK)`, `user_id (FK)`, `token_hash`, `expires_at`, `ip_hash`, `user_agent`, `created_at` | `UNIQUE(token_hash)`, `INDEX(user_id, expires_at)` |
| `verification_tokens` | Tek kullanımlık doğrulama / sıfırlama | `id (PK)`, `user_id (FK)`, `purpose` (`email_verify`, `password_reset`), `token_hash`, `expires_at`, `used_at`, `created_at` | `UNIQUE(token_hash)`, `INDEX(user_id, purpose)` |
| `roles` | Sistem rolleri (`customer`, `support`, `admin`) + `user_roles` eşlemesi | `id (PK)`, `code`, `name`, `permissions_json` (+ `user_roles`: `user_id`, `role_id`, `assigned_at`) | `UNIQUE(code)` |
| `sequences` | Atomik numara sayacı (`M-`, `ORD-`, `T-`) | `key (PK)`, `prefix`, `current_val`, `updated_at` | `PK(key)` |

### B. Ürünler, Shopier Siparişleri, Ödemeler ve İadeler

| Tablo | Amaç | Kritik Alanlar | Unique / Index |
| :--- | :--- | :--- | :--- |
| `service_products` | POK hizmet paketleri (yönetici düzenler) | `id (PK)`, `slug`, `category` (`web_design`, `setup`, `support_monthly`, `support_extra`), `name`, `description`, `price_kurus` (nullable -> belirlenmemişse taslak), `currency` (`TRY`), `page_limit`, `revision_limit`, `support_minutes`, `is_active`, `sort_order`, `updated_at` | `UNIQUE(slug)`, `INDEX(category, is_active)` |
| `shopier_products` | POK ürünü ile Shopier ürün/link eşleşmesi | `id (PK)`, `service_product_id (FK)`, `shopier_product_id`, `checkout_url`, `is_active`, `synced_at` | `UNIQUE(service_product_id, shopier_product_id)` |
| `shopier_orders` | Sipariş kayıtları (ödeme öncesi oluşturulur) | `id (PK)`, `order_code` (`ORD-2026-000001`), `customer_id (FK)`, `service_product_id (FK)`, `shopier_order_id`, `random_nr`, `amount_kurus`, `currency`, `payment_status` (`pending`, `paid`, `failed`, `refunded`), `fulfillment_status` (`awaiting_payment`, `pending_action`, `in_progress`, `completed`, `cancelled`), `created_at`, `paid_at` | `UNIQUE(order_code)`, `UNIQUE(shopier_order_id)`, `INDEX(customer_id, created_at)` |
| `payments` | Doğrulanmış ödeme kayıtları ve idempotency | `id (PK)`, `order_id (FK->shopier_orders.id)`, `provider` (`shopier`), `provider_payment_id`, `idempotency_key`, `amount_kurus`, `currency`, `verification_method` (`webhook_hmac`, `callback_hmac`, `api_recheck`, `admin_manual`), `raw_verified_summary_json`, `verified_at` | `UNIQUE(provider_payment_id)`, `UNIQUE(idempotency_key)`, `INDEX(order_id)` |
| `refunds` | İptal ve iade kayıtları | `id (PK)`, `payment_id (FK)`, `order_id (FK)`, `shopier_refund_id`, `amount_kurus`, `reason`, `status` (`requested`, `processing`, `completed`, `rejected`), `processed_by (FK->users.id)`, `created_at`, `completed_at` | `INDEX(order_id, status)` |

### C. Abonelik Dönemleri ve 120 Dakika Destek Hakları

| Tablo | Amaç | Kritik Alanlar | Unique / Index |
| :--- | :--- | :--- | :--- |
| `subscriptions` | Aylık destek dönemleri (otomatik çekimsiz, manuel yenileme destekli) | `id (PK)`, `customer_id (FK)`, `service_product_id (FK)`, `last_order_id (FK)`, `period_start_utc`, `period_end_utc`, `status` (`active`, `grace`, `expired`, `cancelled`), `renewal_reminder_sent_at`, `created_at` | `INDEX(customer_id, status, period_end_utc)` |
| `support_entitlements` | Dönem veya ek paket kaynaklı dakika havuzu | `id (PK)`, `customer_id (FK)`, `subscription_id (FK nullable)`, `order_id (FK)`, `source_type` (`monthly_package`, `extra_package`, `admin_grant`), `total_minutes`, `used_minutes`, `rollover_minutes`, `valid_from_utc`, `valid_until_utc`, `status` (`active`, `exhausted`, `expired`) | `INDEX(customer_id, status, valid_until_utc)` |
| `support_sessions` | Teknik destek oturumu (AnyDesk / WhatsApp / Web) | `id (PK)`, `ticket_id (FK)`, `customer_id (FK)`, `agent_user_id (FK)`, `channel` (`anydesk`, `whatsapp`, `phone_email`, `other`), `customer_consent_at`, `started_at_utc`, `paused_total_sec`, `ended_at_utc`, `active_minutes`, `connection_status`, `problem_summary`, `resolution_summary`, `status` (`active`, `paused`, `completed`) | `INDEX(customer_id, started_at_utc)`, `INDEX(ticket_id)` |
| `support_usage` | Değişmez dakika hareket defteri (ledger) | `id (PK)`, `entitlement_id (FK)`, `customer_id (FK)`, `session_id (FK nullable)`, `delta_minutes` (negatif kullanım, pozitif ekleme/iade), `reason_type` (`session_deduction`, `whatsapp_work`, `admin_adjustment`, `extra_purchase`, `rollover`), `note`, `actor_user_id (FK)`, `created_at` | `INDEX(customer_id, created_at)`, `INDEX(entitlement_id)` |
| `extra_services` | Ek destek / ek kurulum satın alma tanımları | `id (PK)`, `service_product_id (FK)`, `extra_type` (`extra_minutes`, `setup_addon`, `revision_addon`), `minutes_amount`, `metadata_json`, `is_active` | `UNIQUE(service_product_id)` |

### D. Web Tasarım Projeleri ve Kurulum Hizmeti

| Tablo | Amaç | Kritik Alanlar | Unique / Index |
| :--- | :--- | :--- | :--- |
| `projects` | Web tasarım ve kurulum projeleri | `id (PK)`, `project_code`, `customer_id (FK)`, `order_id (FK)`, `project_type` (`web_design`, `setup`), `title`, `status` (`awaiting_payment`, `payment_verified`, `awaiting_brief`, `under_review`, `designing`, `preview_ready`, `awaiting_customer_revision`, `revising`, `awaiting_approval`, `published`, `delivered`, `cancelled`), `preview_url`, `live_url`, `revision_quota`, `revisions_used`, `created_at`, `updated_at` | `UNIQUE(project_code)`, `UNIQUE(order_id)`, `INDEX(customer_id, status)` |
| `project_briefs` | 15 alanlı tasarım briefi + kurulum sağlayıcı bilgileri | `id (PK)`, `project_id (FK)`, `site_name`, `sector`, `target_audience`, `site_type`, `requested_pages_json`, `design_notes`, `color_preferences`, `reference_urls_json`, `logo_status`, `media_text_notes`, `site_language`, `has_domain (bool)`, `domain_provider`, `has_hosting (bool)`, `hosting_provider`, `has_email (bool)`, `email_provider`, `wants_setup_support (bool)`, `submitted_at` | `UNIQUE(project_id)` |
| `project_files` | Projeye bağlı tasarım/logo dosyaları | `id (PK)`, `project_id (FK)`, `customer_file_id (FK->customer_files.id)`, `purpose` (`logo`, `asset`, `brief_doc`, `deliverable`), `created_at` | `INDEX(project_id)` |
| `revisions` | Revizyon talepleri ve teslimat geçmişi | `id (PK)`, `project_id (FK)`, `revision_no`, `requested_by (FK->users.id)`, `request_notes`, `status` (`requested`, `in_progress`, `completed`, `rejected`), `response_notes`, `created_at`, `completed_at` | `UNIQUE(project_id, revision_no)` |

### E. Destek Talepleri ve Randevu Sistemi

| Tablo | Amaç | Kritik Alanlar | Unique / Index |
| :--- | :--- | :--- | :--- |
| `support_tickets` | Web + WhatsApp birleşik talepler | `id (PK)`, `ticket_code` (`T-2026-000001`), `customer_id (FK)`, `source` (`panel`, `whatsapp_manual`, `whatsapp_api`), `whatsapp_thread_ref`, `subject`, `category`, `description`, `priority` (`low`, `normal`, `high`, `urgent`), `status` (`new`, `reviewing`, `awaiting_appointment`, `appointment_confirmed`, `in_progress`, `awaiting_customer`, `resolved`, `closed`), `created_at`, `updated_at`, `closed_at` | `UNIQUE(ticket_code)`, `INDEX(customer_id, status, updated_at)` |
| `ticket_messages` | Talep içi mesajlar ve iç notlar | `id (PK)`, `ticket_id (FK)`, `sender_user_id (FK nullable)`, `sender_role`, `channel`, `body`, `is_internal_note (bool)`, `created_at` | `INDEX(ticket_id, created_at)` |
| `availability_rules` | Yönetici çalışma takvimi (Pzt-Paz) | `id (PK)`, `day_of_week` (`0=Paz..6=Cts`), `is_open (bool)`, `start_time_tr` (`HH:MM`), `end_time_tr` (`HH:MM`), `slot_duration_min` (`30` veya `60`), `updated_at` | `INDEX(day_of_week, is_open)` |
| `blocked_slots` | Tatil ve yönetici kapatmaları | `id (PK)`, `start_utc`, `end_utc`, `reason`, `created_by (FK)`, `created_at` | `INDEX(start_utc, end_utc)` |
| `appointment_slots` | Çift rezervasyonu engelleyen 30 dk atomik slot tablosu | `id (PK)`, `slot_start_utc`, `slot_end_utc`, `status` (`held`, `booked`, `blocked`), `appointment_id (FK nullable)`, `held_by_customer_id (FK nullable)`, `hold_expires_at_utc` | `UNIQUE(slot_start_utc)`, `INDEX(status, hold_expires_at_utc)` |
| `appointments` | Müşteri destek randevuları | `id (PK)`, `customer_id (FK)`, `ticket_id (FK nullable)`, `start_utc`, `end_utc`, `duration_min` (`30` veya `60`), `status` (`pending_hold`, `confirmed`, `cancelled_by_customer`, `cancelled_by_admin`, `completed`, `no_show`), `anydesk_consent (bool)`, `reminder_sent_at`, `notes`, `created_at`, `updated_at` | `INDEX(customer_id, start_utc)`, `INDEX(status, start_utc)` |

### F. Dosyalar, Bildirimler, Hukuki Onaylar, Ayarlar ve Denetim Logları

| Tablo | Amaç | Kritik Alanlar | Unique / Index |
| :--- | :--- | :--- | :--- |
| `customer_files` | R2 özel dosya meta verileri | `id (PK)`, `customer_id (FK)`, `uploaded_by_user_id (FK)`, `ticket_id (FK nullable)`, `r2_object_key`, `original_filename`, `mime_type`, `size_bytes`, `sha256`, `scan_status`, `created_at`, `deleted_at` | `UNIQUE(r2_object_key)`, `INDEX(customer_id, created_at)` |
| `notifications` | E-posta ve sistem bildirim kayıtları | `id (PK)`, `user_id (FK nullable)`, `channel` (`email`, `in_app`, `whatsapp`), `template_key`, `recipient_masked`, `subject`, `provider_message_id`, `status` (`queued`, `sent`, `failed`, `restricted`), `error_code`, `created_at` | `INDEX(user_id, created_at)`, `INDEX(status)` |
| `consent_records` | KVKK / Mesafeli Sözleşme / AnyDesk onay izleri | `id (PK)`, `user_id (FK nullable)`, `customer_id (FK nullable)`, `consent_type` (`kvkk_aydinlatma_ack`, `kvkk_explicit_consent`, `terms`, `distance_sales`, `pre_info`, `anydesk_remote`), `document_version`, `accepted (bool)`, `ip_hash`, `user_agent`, `created_at` | `INDEX(customer_id, consent_type, created_at)` |
| `audit_logs` | Değiştirilemez güvenlik ve yönetici müdahale izi | `id (PK)`, `actor_user_id (FK nullable)`, `actor_role`, `action`, `target_type`, `target_id`, `before_json`, `after_json`, `ip_hash`, `request_id`, `created_at` | `INDEX(action, created_at)`, `INDEX(target_type, target_id)` |
| `system_settings` | Dinamik ayarlar (çalışma saatleri, devir politikası, limitler, hukuki taslaklar) | `key (PK)`, `value_json`, `is_public (bool)`, `updated_by (FK nullable)`, `updated_at` | `PK(key)` |

---

## 4. Veri Bütünlüğü ve Migration Stratejisi

1. **Migration Aracı:** `drizzle-kit generate` ile SQL migration dosyaları üretilir ve Git'e kaydedilir (Aşama 3 ilk migration: `drizzle/0000_normal_strong_guy.sql`); yerel ortamda `better-sqlite3` + `migrate()`, Aşama 7'de `wrangler d1 migrations apply` ile D1'e uygulanır.
2. **Better Auth Şema Uyumu:** `users`, `sessions`, `accounts` ve `verification_tokens` tabloları doğrudan Better Auth Drizzle adaptörü (`provider: "sqlite"`, `modelName` eşlemesi) ile birleştirilmiştir; aynı amaçla ikinci bir kopya tablo oluşturulmaz. `verification_tokens` tablosunda açık token yerine `SHA-256` hash değerleri (`storeIdentifier: "hashed"` ve e-posta doğrulamada `email-verify:<sha256>`) ile `used_at` tek kullanımlık kontrolü tutulur.
3. **Sıralı Kod Üretimi (`M-100001` vb.) ve Yarış Koşulu (Race Condition) Koruması:** E-posta doğrulaması tamamlandığında `customer_sequences` (`current_val = 100000`) üzerinde yerel ortamda `sqlite.transaction(...).immediate()` (yazma kilidi baştan alınarak) ile `current_val` atomik artırılır ve aynı işlem içinde `customers` (`UNIQUE(user_id)`, `UNIQUE(customer_code)`) tablosuna yazılır. Böylece aynı anda doğrulanmaya çalışılan iki kayıt aynı numarayı alamaz. Aşama 7'de D1 üzerinde `env.DB.batch([...])` atomik sırasına eşlenecektir.
4. **D1 Yedekleme:** Production ortamında her deploy öncesi ve haftalık otomatik `wrangler d1 export` + D1 Time Travel (Free: 7 gün, Paid: 30 gün) ile geri yükleme tatbikatı yapılır.
