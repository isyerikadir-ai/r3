# 13 — Geliştirme Yol Haritası ve Hazır Olma Kontrolü

**Ön Koşul:** Bu yol haritası, Aşama 0 dokümanlarının kullanıcı tarafından incelenip onaylanmasından ve **Bölüm 2'deki eksik kullanıcı kararlarının** netleştirilmesinden sonra yürütülür.

---

## 1. Aşamalı Uygulama Planı (Aşama 1 – Aşama 10)

| Aşama | Kapsam | Bağımlılıklar & Doğrulama Kapısı |
| :--- | :--- | :--- |
| **Aşama 1: Proje İskeleti** | Cloudflare Workers Static Assets, React Router v8, `@cloudflare/vite-plugin`, Tailwind, Drizzle ORM, D1 (`dev/staging/prod`), R2 private bucket, `wrangler.jsonc`, Git/CI temel akışı | **CPU Kapısı:** Better Auth + `node:crypto.scryptSync` deploy edilmiş Staging Free Worker'da 10 ms CPU limitine karşı test edilir |
| **Aşama 2: Üyelik & Müşteri No** | Kayıt, Turnstile, ayrı KVKK onayları, tek kullanımlık e-posta doğrulama, şifre sıfırlama, `M-100001` atomik üretim, rol altyapısı (`customer`, `admin`, `support`) | Free planda doğrulanmış test alıcılarıyla e-posta akışı doğrulanır |
| **Aşama 3: Herkese Açık Site & SEO** | 10 herkese açık sayfa + 8 düzenlenebilir yasal taslak sayfası + iletişim formu + `sitemap.xml`, `robots.txt`, JSON-LD | `noindex` ayrımı doğrulanır; sabit fiyat yazılmaz |
| **Aşama 4: Shopier Entegrasyonu** | Katalog bağlantısı, sepet/seçim koruma, `ORD-...` bekleyen sipariş, Shopier ödeme yönlendirmesi, HMAC-SHA256 webhook + `api_recheck` + idempotency + Cron uzlaşma | **Canlı Test Kapısı:** Gerçek Shopier API anahtarlarıyla doğrulama testi yapılır |
| **Aşama 5: Müşteri Paneli** | 14 menü modülü, Genel Bakış, 15 alanlı Web Tasarım Briefi, 12 adımlı proje takibi, R2 özel dosya yükleme/indirme | IDOR ve magic-byte dosya yükleme testleri geçilir |
| **Aşama 6: Destek & Randevu** | Birleşik talepler (`T-2026-xxxxxx`), WhatsApp manuel kayıt, dinamik çalışma saatleri (TSİ), 30/60 dk slotlar, `db.batch()` + `UNIQUE` çift rezervasyon engeli, AnyDesk onayı | 10 eşzamanlı rezervasyon testi (`1 başarılı / 9 çakışma`) geçilir |
| **Aşama 7: Dakika Yönetimi** | Aylık 120 dk hak, oturum başlat/duraklat/bitir sayacı, WhatsApp süre kaydı, `support_usage` defteri, ek 30/60 dk satın alma | Ödeme doğrulamadan ek dakika açılmadığı test edilir |
| **Aşama 8: Yönetici Paneli** | 21 menü modülü, MFA zorunluluğu, paket/fiyat/takvim/politika yönetimi, WhatsApp eşleştirme, iade kontrolü, `audit_logs` | Yönetici müdahalelerinin tamamı loglanır |
| **Aşama 9: Güvenlik, Yedekleme & Test** | OWASP ASVS v5.0 kontrolü, güvenlik başlıkları/CSP, tam Vitest + Playwright paketi, `wrangler d1 export` yedekleme & geri yükleme testi | Tüm fonksiyonel, güvenlik ve performans testleri yeşil |
| **Aşama 10: Canlıya Alma** | `pok.com.tr` Custom Domain/DNS, HTTPS, Workers Paid geçişi ($5/ay — e-posta & CPU güvencesi için), üretim D1 migration, canlı doğrulamalar | Canlı smoke test + yasal metin ve ETBİS kontrolü |

---

## 2. Kodlamaya Başlamadan Önce Netleştirilmesi Gereken Eksik Kullanıcı Kararları

Aşağıdaki kararlar Aşama 1 veya ilgili aşama öncesinde işletme sahibi tarafından belirlenmelidir (bu değerler kod içine sabitlenmeyecek, ancak seed/ayar tasarımı için netlik gerekir):

1. **Çalışma Saatleri:** Pazartesi, Salı, Cumartesi ve Pazar "Tam gün" ifadelerinin kesin başlangıç/bitiş saatleri (ör. `09:00 – 18:00` veya `10:00 – 22:00`) ve resmî tatil kuralı.
2. **Paket Fiyatları ve Limitler:**
   - Web tasarım paketleri (kaç paket olacak, isimleri, TL fiyatları, sayfa sayıları, revizyon hakları).
   - Ek kurulum ve yapılandırma hizmeti fiyatı.
   - Aylık 120 dk uzaktan destek paketi fiyatı.
   - Ek destek paketleri (ör. Ek 30 dk / Ek 60 dk fiyatları).
3. **Dakika Yuvarlama ve Devir Politikası:**
   - Kullanılmayan aylık dakikalar sonraki aya devredecek mi (ör. hiç devretmez vs max 30 dk devir)?
   - Oturum süresi gerçek dakika mı, yoksa ör. 5 dakikalık dilimlere mi yuvarlanacak?
   - Randevuya gelmeyen müşteri (`no_show`) için dakika düşülecek mi?
4. **Üretim E-posta & Paid Plan Tercihi:** Canlıya çıkarken **Cloudflare Workers Paid ($5/ay)** mı kullanılacak, yoksa harici bir e-posta sağlayıcısı (ör. Resend/Brevo) mı tercih edilecek?
5. **Shopier Mağaza Modu:** Shopier hesabında REST API / Personal Access Token ve Webhook özelliğinin aktif olup olmadığı (geliştirici moduna başvuru gerekip gerekmediği).
6. **Ticari/Hukuki Künye & Vergi Durumu:** Şirket/şahıs unvanı, vergi dairesi/no, KEP adresi, ETBİS numarası ve mali müşavirin e-Arşiv/fatura yönlendirmesi.
7. **WhatsApp İş Numarası:** Faz 1'de kullanılacak sabit WhatsApp Business hattı ve Faz 2 Cloud API hedefleniyorsa bunun zamanlaması.
