# 09 — Destek Talepleri, WhatsApp, AnyDesk ve Randevu Mimarisi

---

## 1. Birleşik Destek Talebi Sistemi (`T-2026-xxxxxx`)

İki kaynaktan gelen tüm talepler `support_tickets` tablosunda birleşir:
- **Kanal A — Müşteri Paneli:** Müşteri doğrudan konu, kategori (13 kategori), açıklama ve R2 özel ek dosyalarıyla talep açar.
- **Kanal B — WhatsApp Business:**
  - **Faz 1 (İlk Sürüm):** Yönetici, WhatsApp Business uygulamasından gelen mesajı paneldeki **"WhatsApp Talepleri"** ekranından müşteri numarası (`M-100001`) ile eşleştirerek talep oluşturur veya mevcut talebe bağlar. Müşteriye panel/randevu linki iletilir.
  - **Faz 2 (Cloud API Araştırması Sonucu):** Meta'nın **WhatsApp Coexistence** özelliği sayesinde Business App (v2.24.17+) ile Cloud API aynı numarada Tech Provider Embedded Signup üzerinden birlikte çalışabilmektedir (ancak uygulamanın 14 günde bir açılması şartı, grup sohbetlerinin senkronize olmaması ve Tech Provider bağımlılığı vardır). Ekim 2026 itibarıyla Meta, numara başına aylık **1.000 ücretsiz servis mesajı** sonrası Türkiye (`+90`) servis/utility mesajlarını **$0.0009 USD** olarak ücretlendirmektedir. Bu nedenle Faz 1'de ek maliyet ve bağımlılık olmadan manuel eşleştirme ile başlanıp Faz 2'de hacme göre Cloud API entegrasyonu devreye alınacaktır.

---

## 2. Destek Randevu Sistemi ve Çalışma Takvimi

### Varsayılan Dinamik Çalışma Kuralları (`availability_rules`, TSİ `Europe/Istanbul`)
| Gün | İlk Kural Durumu | Yönetici Düzenleme |
| :--- | :--- | :--- |
| Pazartesi | Tam gün (başlangıç/bitiş saati **yönetici tarafından ayarlanır**, sabit kodlanmaz) | Açık/Kapalı, Saat aralığı, 30/60 dk |
| Salı | Tam gün (yönetici ayarlar) | Açık/Kapalı, Saat aralığı, 30/60 dk |
| Çarşamba | `21:00 – 22:00` (yönetici değiştirebilir) | Açık/Kapalı, Saat aralığı |
| Perşembe | `21:00 – 22:00` (yönetici değiştirebilir) | Açık/Kapalı, Saat aralığı |
| Cuma | `21:00 – 22:00` (yönetici değiştirebilir) | Açık/Kapalı, Saat aralığı |
| Cumartesi | Tam gün (yönetici ayarlar) | Açık/Kapalı, Saat aralığı |
| Pazar | Tam gün (yönetici ayarlar) | Açık/Kapalı, Saat aralığı |

### Randevu İş Kuralları
- **Kalan Süre Kısıtı:** Müşterinin aktif kalan süresi `< 30 dk` ise randevu açamaz (ek süre satın alması önerilir); `30–59 dk` arası ise yalnızca **30 dakikalık** randevu seçebilir; `>= 60 dk` (ve 120 dk paketi dahil) ise yönetici izin verdiyse 30 veya 60 dakikalık randevu seçebilir.
- **Zaman Saklama:** Tüm slotlar veritabanında UTC (`slot_start_utc`) olarak tutulur; müşteriye ve yöneticiye TSİ (`Europe/Istanbul`) olarak gösterilir.

---

## 3. Çift Rezervasyonu (Double Booking) Engelleme Mimarisi

> **Kritik Gereksinim:** İki müşteri aynı anda "Randevuyu Onayla"ya basarsa yalnızca biri başarılı olmalı, diğeri temiz bir çakışma hatası (`409 Conflict`) almalıdır.

### Tasarım: Sabit 30 Dakikalık Atomik Slotlar + D1 `batch()` + `UNIQUE` Kısıtı

1. **30 Dakikalık Temel Birim:** Tüm takvim 30 dakikalık bloklara bölünür (60 dakikalık randevu **ardışık 2 slotu** birden rezerve eder).
2. **Veritabanı Kısıtı:** `appointment_slots` tablosunda `UNIQUE(slot_start_utc)` tanımlıdır.
3. **Adım 1 — Geçici Kilitleme (`hold`, 10 dakika TTL):**
   - Önce süresi geçmiş kilitler temizlenir (`DELETE FROM appointment_slots WHERE status = 'held' AND hold_expires_at_utc < ?now`).
   - Ardından tek bir `env.DB.batch([...])` çağrısı içinde ilgili 1 (veya 2) slot `INSERT INTO appointment_slots ...` ile eklenir.
   - Eşzamanlı ikinci istek `UNIQUE(slot_start_utc)` ihlaliyle başarısız olur -> D1 tüm batch'i geri alır -> istemciye `409 SLOT_TAKEN` döner.
4. **Adım 2 — Kesin Onay (`confirm`):**
   - `db.batch()` içinde slotların hâlâ `held` ve müşteriye ait olduğu doğrulanarak `status = 'booked'` yapılır, `appointments` kaydı `confirmed` durumuna geçirilir.
5. **Cron Temizliği:** 5 dakikalık Cron Trigger terk edilmiş `held` kayıtlarını temizler.
6. **Durable Objects Gereksinimi:** Tek teknisyen/yönetici takvimi için D1'in tek-yazıcı (single-primary) SQLite mimarisi ve `UNIQUE` kısıtı %100 atomik garanti sunar. Bu aşamada Durable Objects eklemek gereksiz altyapı karmaşıklığı yaratacağından **kullanılmaz** (ADR-004).

---

## 4. Aylık 120 Dakika Hak ve Sayaç İşleyişi

- **Başlangıç Hakkı:** Aylık destek paketi doğrulandığında `support_entitlements` kaydı `total_minutes = 120`, `used_minutes = 0` ile açılır.
- **Sayaç Kuralları:**
  - Yönetici `support_sessions` üzerinden oturumu başlattığında (`active`) sayaç başlar.
  - Müşteri beklenirken (`paused`) bekleme süresi `paused_total_sec` olarak kaydedilir ve faturalanan dakikaya eklenmez.
  - Oturum bittiğinde (`ended`) aktif dakika yuvarlama kuralı (yönetici ayarından: örn. en yakın 1 dk veya 5 dk — varsayılan tam dakika) uygulanır ve `support_usage` defterine negatif `delta_minutes` kaydı atılır.
  - **WhatsApp Çalışması:** Yönetici WhatsApp üzerinden aktif teknik destek verdiğinde manuel oturum süresi düşebilir.
  - **Ücretsiz İşlemler:** Randevu oluşturma ve kısa bilgilendirmeler düşülmez (politika `system_settings` üzerinden yönetici tarafından açılıp kapatılabilir).
  - **Yönetici Müdahalesi:** Yönetici dakika ekler/çıkarırsa `support_usage` + `audit_logs` zorunlu gerekçeyle güncellenir.
- **AnyDesk Süreci:** Müşteri arayüzünde yalnızca **AnyDesk** adı kullanılır; müşteriden açık bağlantı onayı alınır; oturumda bağlantı durumu, sorun özeti ve çözüm özeti kaydedilir.
