# 10 — Test Planı (Fonksiyonel, Güvenlik ve Performans)

**Test Araçları:**
- **Birim & Entegrasyon:** Vitest + `@cloudflare/vitest-pool-workers` (gerçek `workerd` + yerel D1 + yerel R2 bağlamlarıyla)
- **Uçtan Uca (E2E) & Eşzamanlılık:** Playwright (Chromium + mobil viewport)
- **Canlı Smoke / CPU Bütçe Testi:** Deploy edilmiş Staging Workers Free ortamı (`wrangler deploy --env staging`)

---

## 1. Fonksiyonel Test Senaryoları

| Modül | Test Kapsamı | Beklenen Sonuç |
| :--- | :--- | :--- |
| **Üyelik & Doğrulama** | Kayıt, benzersiz e-posta kontrolü, tek kullanımlık token, ikinci kullanımda red, doğrulama sonrası atomik `M-100001` üretimi | Doğrulanmamış kullanıcı panele giremez; aynı token 2. kez `400/410` döner; müşteri kodları çakışmaz |
| **Giriş & Şifre Sıfırlama** | Hatalı şifre, başarılı giriş, şifre sıfırlama token'ı, sıfırlama sonrası eski oturumların kapanması | Eski oturum çerezleri geçersizleşir |
| **Shopier & Sipariş** | Giriş öncesi ürün seçiminin korunması, `pending` sipariş, geçerli webhook + `api_recheck` ile aktivasyon, sahte/imzasız callback reddi | Callback tek başına ödeme onaylamaz; yalnızca sunucu doğrulamalı ödeme hak tanımlar |
| **Web Tasarım & Brief** | Brief formu (15 alan), 12 adımlı durum geçişleri, revizyon hakkı sayacı | Revizyon limiti dolduğunda yeni revizyon engellenir (yönetici ek hak verene kadar) |
| **Destek & Dakika** | 120 dk başlangıç, oturum başlat/duraklat/bitir, WhatsApp kaydı, yönetici müdahalesi + audit log, ek 30/60 dk satın alma | Kalan süre doğru düşer; müşteri müdahalesi değil tüm yönetici müdahaleleri `audit_logs`'ta görünür |
| **Randevu** | TSİ saat gösterimi, kalan süreden uzun randevu sunmama, 30/60 dk rezervasyon, iptal sonrası slotun açılması | Kalan süresi 45 dk olan müşteri 60 dk slot seçemez; iptal edilen slot yeniden müsait olur |
| **R2 Dosya Yönetimi** | İzinli dosya yükleme, özel erişim, silme | Yalnızca sahip müşteri ve yetkili yönetici indirebilir |

---

## 2. Güvenlik Test Senaryoları (OWASP ASVS v5.0)

1. **IDOR / Veri İzolasyonu:** Müşteri A'nın oturumuyla Müşteri B'nin `order_id`, `ticket_id`, `project_id`, `file_id`, `appointment_id` veya `M-100002` kodu üzerinden GET/PATCH/DELETE denenir -> tamamı `403/404` dönmelidir.
2. **Yetki Yükseltme:** Müşteri oturumuyla `/api/admin/*` uçlarına istek -> `403`. MFA doğrulamasız yönetici token'ıyla `/api/admin/*` -> `401/403`.
3. **SQL Injection & XSS:** Form, brief, talep açıklaması ve arama parametrelerinde SQLi ve `<script>` / SVG XSS payload'ları -> parametreli Drizzle sorgusuyla zararsız kalmalı, CSP engellemelidir.
4. **CSRF & Session:** Farklı origin'den state değiştiren POST istekleri, SameSite çerez ve Origin kontrolüyle reddedilir.
5. **Dosya Yükleme Saldırıları:** `.html`/`.svg`/`.php`/`.exe` yükleme, `.png` uzantılı içine PHP/HTML gömülü dosya (magic-byte uyuşmazlığı), boyut aşımı -> `400/415` ile reddedilir.
6. **Sahte & Tekrarlı Webhook:** Yanlış `Shopier-Signature`, değiştirilmiş `total_order_value`, aynı `provider_payment_id` ile 5 kez ardışık webhook -> ilki dışında hak tanımlanmaz (idempotent).

---

## 3. Performans, Eşzamanlılık ve Free Plan Testleri

1. **Çift Rezervasyon Eşzamanlılık Testi (`Promise.all`):** 10 eşzamanlı istek aynı `slot_start_utc` için `hold` ve `confirm` dener -> **kesinlikle 1 başarılı (`200/201`), 9 çakışma (`409`)**.
2. **Workers Free 10 ms CPU Testi:** Deploy edilmiş Staging Worker'da `register`, `login`, SSR `/`, `/paketler`, `/panel` isteklerinde CPU süresi ölçümü (özellikle `scryptSync` hashleme süresinin 10 ms sınırını aşıp aşmadığı doğrulanır).
3. **D1 Sorgu Verimliliği:** `EXPLAIN QUERY PLAN` ile tüm liste ve filtreleme sorgularının indeks kullandığı, tam tablo taraması yapmadığı ve Free plan 5M satır okuma / 100k satır yazma limitinden uzak kaldığı doğrulanır.
4. **Yedekleme & Geri Yükleme Testi:** Staging D1 veritabanından `wrangler d1 export` alınır, temiz test DB'ye geri yüklenir ve veri bütünlüğü doğrulanır.
