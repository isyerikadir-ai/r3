# 05 — API Tasarımı ve Yetkilendirme Sözleşmesi

**Mimari Stil:** HTTP JSON REST (`/api/*`) + React Router v8 Server Loaders/Actions
**Doğrulama:** Zod şemaları ile istek gövdesi, sorgu parametreleri ve ortam değişkeni doğrulaması
**Standart Hata Yapısı:** `{ error: { code: string, message: string, requestId: string, details?: unknown } }`

---

## 1. Yetkilendirme ve Erişim Katmanları

| Seviye | Kural | Uygulama |
| :--- | :--- | :--- |
| `public` | Kimlik doğrulama gerekmez | Turnstile (form gönderimlerinde) + IP rate limit |
| `authenticated` | Geçerli HttpOnly oturum çerezi + `email_verified = true` | `requireVerifiedCustomer(request, env)` |
| `ownership` | `record.customer_id === session.customer.id` | Her tekil kaynak (`GET/PATCH/DELETE /api/.../:id`) sunucuda sahipliği doğrular; başkasının kaydı için `404` veya `403` döner |
| `admin` | `role === 'admin'` + doğrulanmış MFA oturumu | `requireAdminMfa(request, env)` + zorunlu `audit_logs` yazımı |
| `webhook` | İmzalı harici sistem isteği | HMAC-SHA256 zaman sabitli karşılaştırma (`timingSafeEqual`) + idempotency |

> **Asla Yapılmayacak:** `customer_code` (`M-100001`), `order_code` veya `ticket_code` üzerinden sahiplik varsayımı yapılmaz; oturumdaki `user_id -> customer_id` eşlemesi tek yetkilendirme kaynağıdır.

---

## 2. Uç Nokta Kataloğu

### A. Kimlik Doğrulama (`/api/auth/*`)
- `POST /api/auth/register` (`public` + Turnstile): Kayıt, şifre güç kontrolü, `consent_records` ayrık kaydı, doğrulama e-postası tetikleme.
- `POST /api/auth/verify-email` (`public`): Tek kullanımlık token doğrulama -> `email_verified = true` -> atomik `M-100001` müşteri numarası ataması.
- `POST /api/auth/login` (`public` + Turnstile / rate limit): E-posta + parola girişi; doğrulanmamış e-posta girişinde hesap aktif sayılmaz.
- `POST /api/auth/logout` (`authenticated`): Oturum sonlandırma ve çerez silme.
- `POST /api/auth/forgot-password` & `POST /api/auth/reset-password` (`public`): Tek kullanımlık, süreli sıfırlama bağlantısı.
- `POST /api/auth/mfa/*` (`authenticated` / `admin`): TOTP kurulumu ve doğrulaması.

### B. Herkese Açık Katalog & İletişim (`/api/public/*`)
- `GET /api/public/packages`: Yönetici tarafından aktifleştirilmiş paketler (fiyat belirlenmemişse `"Teklif / Belirlenecek"` durumu döner).
- `GET /api/public/legal/:slug`: Yönetici panelinden düzenlenen yasal metin taslakları / onaylı metinler.
- `POST /api/public/contact`: Turnstile korumalı iletişim formu.

### C. Müşteri Paneli API (`/api/panel/*` — `authenticated` + `ownership`)
- `GET /api/panel/overview`: Müşteri no, aktif hizmetler, bekleyen sipariş, proje, talep, randevu, kalan dakika ve son ödeme özeti.
- `GET/PATCH /api/panel/profile`: Müşteri profili güncelleme (ad/soyad/telefon/fatura bilgisi).
- `GET /api/panel/orders` & `GET /api/panel/orders/:orderId`: Sipariş listesi ve detayı.
- `POST /api/panel/checkout/initiate`: Seçili ürün için `ORD-...` bekleyen sipariş oluşturma ve Shopier ödeme linki / formu üretme.
- `GET /api/panel/projects`, `POST /api/panel/projects/:projectId/brief`, `POST /api/panel/projects/:projectId/revisions`: Web tasarım projeleri, 15 alanlı brief gönderimi, revizyon talebi.
- `GET/POST /api/panel/tickets`, `GET/POST /api/panel/tickets/:ticketId/messages`: Destek talebi açma ve mesajlaşma.
- `GET /api/panel/appointments/availability?date=YYYY-MM-DD&duration=30|60`: `Europe/Istanbul` saat diliminde müsait slotları listeler; kalan dakikası yetersiz müşteriye uzun randevu sunmaz.
- `POST /api/panel/appointments/hold`: 30 dk slot(lar) için 10 dakikalık geçici rezervasyon (`held`).
- `POST /api/panel/appointments/confirm`: Geçici kilidi kesin randevuya çevirir (AnyDesk onayı ve kalan dakika kontrolüyle).
- `POST /api/panel/appointments/:id/cancel` & `POST /api/panel/appointments/:id/reschedule`: İptal / yeniden planlama.
- `GET /api/panel/support/entitlements` & `GET /api/panel/support/usage`: Aylık 120 dk hakkı, kullanılan ve kalan dakika dökümü.
- `POST /api/panel/files/upload` & `GET /api/panel/files/:fileId/download`: Magic-byte + boyut + uzantı kontrollü R2 özel dosya yükleme/indirme.

### D. Shopier Webhook ve Callback (`/api/webhooks/shopier`, `/api/payments/shopier/*`)
- `POST /api/webhooks/shopier` (`webhook`): Raw body HMAC-SHA256 imza doğrulama -> `api_recheck` -> idempotent ödeme/hak tanımlama.
- `POST /api/payments/shopier/callback` (`public` + HMAC): Müşterinin ödeme dönüş sayfası; **tek başına kanıt sayılmaz**, imza + Shopier API doğrulaması yoksa `"Ödeme doğrulanıyor"` durumunda bekletilir.

### E. Yönetici Paneli API (`/api/admin/*` — `admin` + MFA)
- `GET/PATCH /api/admin/customers`, `GET /api/admin/customers/:id`: Müşteri listesi ve tekil görünüm.
- `GET/PATCH /api/admin/products`: Paket fiyatları, sayfa/revizyon hakları ve ek hizmetleri yönetme.
- `GET /api/admin/orders`, `POST /api/admin/orders/:id/verify-manual`, `POST /api/admin/refunds`: Sipariş ve iade yönetimi.
- `GET/PATCH /api/admin/projects/:id/status`: 12 adımlı web proje durum geçişleri.
- `GET/POST/PATCH /api/admin/tickets`, `POST /api/admin/tickets/whatsapp-import`: WhatsApp Business manuel talep girişi ve müşteri numarası eşleştirme.
- `POST /api/admin/support-sessions/start|pause|resume|end`: Aktif destek süresi sayacı ve AnyDesk işlem/çözüm kaydı.
- `POST /api/admin/support-usage/adjust`: Yönetici dakika müdahalesi (zorunlu gerekçe + `audit_logs`).
- `GET/PUT /api/admin/availability-rules`, `POST/DELETE /api/admin/blocked-slots`: Çalışma takvimi ve tatil kapatmaları.
- `GET/PUT /api/admin/settings`, `GET /api/admin/audit-logs`, `GET /api/admin/notifications`.

### F. Cron Trigger Görevleri (`scheduled()` handler — Free planda en fazla 5 cron)
1. **Her 5 dakikada bir (`*/5 * * * *`):** Süresi dolmuş `held` randevu slotlarını temizle.
2. **Saatlik (`0 * * * *`):** Yaklaşan randevu hatırlatmaları (örn. 24 saat ve 1 saat kala) + süresi dolan abonelik yenileme hatırlatması.
3. **Her 15 dakikada bir (`*/15 * * * *`):** Bekleyen (`pending`) Shopier siparişleri için `orders/get` uzlaşma kontrolü.
4. **Günlük (`0 21 * * *` UTC = 00:00 TR):** Süresi biten destek haklarını kapatma / devir politikası uygulama.
