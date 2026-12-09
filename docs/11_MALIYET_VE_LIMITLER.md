# 11 — Maliyet Analizi ve Cloudflare Free / Paid Limitleri

**Temel Strateji:** Geliştirme ve ilk kurulumda mümkün olan tüm bileşenleri **Cloudflare Free** planında çalıştırmak; yalnızca teknik/üretim zorunluluğu olan kalemleri şeffaf biçimde raporlamak.

---

## 1. Doğrulanmış Cloudflare Plan Limitleri (Aralık 2026)

| Servis | Cloudflare Free Plan Limitleri | Cloudflare Paid Plan (`Workers Paid`: $5/ay taban) | POK İçin Yeterlilik Değerlendirmesi |
| :--- | :--- | :--- | :--- |
| **Workers İstek** | **100.000 istek / gün** (00:00 UTC sıfırlanır; aşılırsa hata döner) | **10 milyon istek / ay** dahil (+$0.30 / milyon) | Başlangıç trafiği için Free plan yeterlidir |
| **Workers CPU Süresi** | **10 ms CPU / istek** (ağ I/O hariç; kripto/render dahil) | **Varsayılan 30 sn** (en fazla 5 dk); 30M CPU-ms/ay dahil | **KRİTİK RİSK:** Parola hashleme (`scrypt`) 10 ms'yi zorlayabilir; Aşama 1 canlı testi gerekirse Paid ($5/ay) önerilebilir |
| **Workers Bellek / Boyut** | 128 MB RAM, 64 MiB script, 50 alt istek/istek, 100 Worker | 128 MB RAM, 10.000 alt istek/istek | Free plan yeterlidir |
| **Workers Cron Triggers** | **En fazla 5 Cron Trigger** (en sık `*/1` dk) | 1.000 Cron Trigger | POK'un 4 Cron görevi Free limite sığar |
| **D1 Veritabanı** | **5 milyon satır okuma / gün**, **100.000 satır yazma / gün**, 5 GB toplam, 10 DB, max 500 MB/DB, **7 gün Time Travel** | 25 milyar okuma / ay, 50 milyon yazma / ay, 5 GB dahil, max 10 GB/DB, **30 gün Time Travel** | İndeksli sorgularla başlangıç için Free yeterli; ancak aşılırsa gün sonuna kadar sorgular bloke olur |
| **R2 Depolama** | **10 GB/ay**, 1M Class A (yazma), 10M Class B (okuma), **0 $ egress** | $0.015–0.0185/GB-ay *(2027 tarife güncellemesi)*, 0 $ egress | Free plan POK müşteri dosyaları için uzun süre yeterlidir |
| **Turnstile** | **Sınırsız doğrulama**, 20 widget, 10 hostname/widget | Enterprise'da marka kaldırma | Free plan tamamen yeterlidir |
| **Durable Objects** | 100.000 istek/gün, 13.000 GB-sn/gün, 5 GB (yalnızca SQLite-backed) | 1M istek/ay, 400k GB-sn/ay dahil | İlk sürümde kullanılmayacak; gerekirse Free sınırları içinde |
| **Email Sending** | **Yalnızca doğrulanmış alıcı adreslerine gönderim** (en fazla 200 adres/hesap). Rastgele müşteri adresine gönderimde **`E_RECIPIENT_PLAN_RESTRICTED`** hatası | **3.000 giden e-posta / ay dahil** (+$0.35 / 1.000 e-posta); **herhangi bir müşteri adresine gönderilebilir** | **ÜRETİMDE ÜCRETLİ PLAN VEYA HARİCİ SAĞLAYICI ŞARTTIR** |

---

## 2. Ücretli Özellik Gereksinimi Analizi (Şeffaf Beyan)

### Zorunlu Üretim İhtiyacı: Gerçek Müşterilere E-posta Gönderimi
Cloudflare Workers Free planı, Email Sending servisinde **yalnızca hesapta önceden doğrulanmış test alıcılarına** gönderime izin verir. Kayıt olan rastgele bir Türk müşterisine doğrulama e-postası veya şifre sıfırlama göndermek Free planda teknik olarak mümkün değildir (`E_RECIPIENT_PLAN_RESTRICTED`).

**Alternatifler ve Maliyet Karşılaştırması:**

| Seçenek | Aylık Sabit Maliyet | Kota & Avantajlar | Dezavantajlar |
| :--- | :--- | :--- | :--- |
| **Seçenek A: Cloudflare Workers Paid** *(Önerilen)* | **$5 USD / ay** | • **3.000 e-posta/ay** dahil (sonrası $0.35/1000)<br>• **Workers CPU limiti 10 ms -> 30 sn** (parola hashleme riskini tamamen çözer)<br>• **D1** 25B okuma / 50M yazma + **30 gün Time Travel**<br>• Tek fatura, tek altyapı | Geliştirme bitip canlıya geçene kadar gerekmez; canlıya geçişte açılabilir |
| **Seçenek B: Workers Free + Harici İşlemsel E-posta API (Örn. Resend / Brevo / Postmark)** | **$0 / ay** *(sağlayıcı ücretsiz katmanında)* | Workers Free kalırken harici REST API (`fetch`) ile müşteriye mail atılabilir (ör. Resend 3.000/ay veya Brevo 300/gün ücretsiz katmanı — canlıya geçmeden önce güncel ücretsiz kota kontrol edilmeli) | Workers Free 10 ms CPU limiti (Better Auth hashleme riski) devam eder; ikinci bir üçüncü taraf ve ek KVKK yurt dışı aktarım satıcı kaydı doğar |

**Öneri:** Geliştirme (Aşama 1–9) süresince **Cloudflare Free ($0/ay)** kullanılıp doğrulanmış geliştirici/test e-posta adresleriyle test edilmesi; **Aşama 10 (Canlıya Alma)** öncesinde hem gerçek müşteri e-postaları hem 30 sn CPU güvencesi hem 30 gün D1 Time Travel için **Cloudflare Workers Paid ($5/ay)** planına geçilmesi en sade ve güvenli yoldur.

---

## 3. Diğer Üçüncü Taraf Maliyetleri

- **Shopier:** Aylık sabit ücret yoktur; işlem başına Shopier komisyon oranları uygulanır (satıcı panelinizdeki güncel oran esas alınır).
- **WhatsApp:** Faz 1 (WhatsApp Business uygulaması manuel) = **$0**. Faz 2 (Cloud API) = numara başına aylık ilk **1.000 servis mesajı ücretsiz**, sonrası Türkiye (`+90`) için `$0.0009/mesaj` (utility/service) ve `$0.0109/mesaj` (marketing) + varsa BSP/Tech Provider ücreti.
- **AnyDesk:** Müşteri arayüzünde yalnızca "AnyDesk" adı kullanılır; ticari/işletme kullanım lisansı ve maliyet uygunluğu işletme tarafından ayrıca kontrol edilip sağlanmalıdır.
- **Alan Adı (`pok.com.tr`):** Mevcut alan adı yenileme ücreti dışında Cloudflare DNS ücretsizdir.

---

## 4. D1 Limit Aşımı Koruma Stratejisi

- Tüm sık okunan liste/paket sorgularında `WHERE` + `INDEX` kullanılır (`SELECT *` ve gereksiz `JOIN` yapılmaz).
- Halka açık paket/hizmet/SSS sayfaları için Cloudflare Cache / prerender kullanılarak D1 okuma sayısı minimumda tutulur.
- D1 hata verirse kritik yazma işlemleri (ödeme, randevu) yarım bırakılmaz: ödeme webhook'ları `500/503` dönerek Shopier yeniden denemesini tetikler; randevuda `batch()` ya hep ya hiç çalışır; müşteri verisi asla bozuk/yarım yazılmaz.
