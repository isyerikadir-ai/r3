# 07 — UI/UX ve Tasarım Sistemi Şartnamesi (POK.COM.TR)

**Marka Kişiliği:** Minimal, kurumsal, güven veren, hızlı, sade ve çözüm odaklı Türk bilişim markası.
**Erişilebilirlik Hedefi:** WCAG 2.1 AA (klavye gezinmesi, yüksek kontrast, net odak halkaları, Türkçe ekran okuyucu etiketleri).

---

## 1. Bilgi Mimarisi ve Sayfa Haritası

### A. Herkese Açık Sayfalar (SEO İndekslenir)
1. `/` — Ana sayfa (Değer önerisi, "Alan adı & hosting sizde kalır" vurgusu, 3 temel hizmet, süreç adımları, güven/KVKK özeti, CTA)
2. `/hakkimizda` — Marka yaklaşımı, çalışma disiplini, şeffaf kapsam
3. `/hizmetler` — Tüm hizmetlerin genel özeti
4. `/hizmetler/web-sitesi-tasarimi` — Tasarım, HTML/CSS/JS/PHP geliştirme, SEO, yayınlama süreci
5. `/hizmetler/kurulum-destegi` — Domain/hosting rehberliği, DNS/SSL, Outlook/Thunderbird/mobil e-posta kurulumu
6. `/hizmetler/teknik-destek` — Aylık 120 dk AnyDesk destek kapsamı ve kapsam dışı işlemler
7. `/paketler` — Karşılaştırmalı paket kartları (fiyat/kota değerleri veritabanından okunur)
8. `/portfoy` — Referans projeler ve örnek çalışmalar
9. `/sikca-sorulan-sorular` — İş modeli, Shopier, 120 dk, AnyDesk, hosting mülkiyeti SSS
10. `/iletisim` — Turnstile korumalı iletişim formu + WhatsApp Business iletişim kanalı

### B. Kimlik ve Yasal Sayfalar
- **Kimlik (`noindex, nofollow`):** `/giris`, `/kayit`, `/eposta-dogrula`, `/sifremi-unuttum`, `/sifre-sifirla`
- **Yasal (Taslak / Onaylı Mod):** `/yasal/kvkk-aydinlatma`, `/yasal/gizlilik-politikasi`, `/yasal/cerez-politikasi`, `/yasal/hizmet-sartlari`, `/yasal/mesafeli-hizmet-sozlesmesi`, `/yasal/on-bilgilendirme-formu`, `/yasal/iptal-ve-iade`, `/yasal/teknik-destek-kosullari`

### C. Müşteri Paneli (`/panel/*` — `noindex, nofollow`, 14 Menü)
1. Genel Bakış (`/panel`)
2. Profilim (`/panel/profil`)
3. Siparişlerim (`/panel/siparisler`)
4. Web Sitesi Projelerim (`/panel/projeler`)
5. Yeni Web Sitesi Talebi (`/panel/projeler/yeni-talep`)
6. Destek Taleplerim (`/panel/destek`)
7. Yeni Destek Talebi (`/panel/destek/yeni`)
8. Randevularım (`/panel/randevular`)
9. Destek Paketim (`/panel/destek-paketi`)
10. Kalan Destek Sürem (`/panel/destek-suresi`)
11. Ek Hizmet Satın Al (`/panel/ek-hizmetler`)
12. Ödeme Geçmişim (`/panel/odemeler`)
13. Belgelerim (`/panel/belgeler`)
14. Hesap ve Güvenlik Ayarları (`/panel/guvenlik`)

### D. Yönetici Paneli (`/yonetim/*` — `noindex, nofollow`, MFA Zorunlu, 21 Menü)
1. Genel Bakış, 2. Müşteriler, 3. Siparişler, 4. Shopier Ödemeleri, 5. Web Tasarım Projeleri, 6. Tasarım Briefleri, 7. Revizyonlar, 8. Destek Talepleri, 9. WhatsApp Talepleri, 10. Randevu Takvimi, 11. Çalışma Saatleri, 12. Destek Paketleri, 13. Kullanılan Destek Dakikaları, 14. Ek Hizmetler, 15. Abonelik Dönemleri, 16. İptal ve İadeler, 17. Dosya Yönetimi, 18. Bildirim Kayıtları, 19. Kullanıcı Yetkileri, 20. Sistem Ayarları, 21. Güvenlik ve İşlem Logları.

---

## 2. Renk, Tipografi ve Bileşen Sistemi

### Renk Paleti (Yüksek Kontrast Kurumsal Bilişim Teması)
- **Ana Arka Plan:** `#F8FAFC` (Slate 50) / Kart Yüzeyi: `#FFFFFF` / İnce Kenarlık: `#E2E8F0`
- **Birincil Metin:** `#0F172A` (Slate 900) / İkincil Metin: `#475569` (Slate 600)
- **Marka Birincil (Güven Laciverti):** `#0F2942` (Koyu Lacivert) & Etkileşim Mavisi: `#1D4ED8` (Hover: `#1E40AF`)
- **Vurgu / Başarı (Durum):** `#0D9488` (Teal — aktif paket / kalan dakika)
- **Uyarı / Bekleyen:** `#D97706` (Amber — brief / ödeme bekleniyor)
- **Hata / İptal:** `#DC2626` (Red)

### Tipografi ve Türkçe Formatlama
- **Font Ailesi:** `Plus Jakarta Sans` (başlıklar) + `Inter` (arayüz/gövde) + `JetBrains Mono` (`M-100001`, `ORD-...`, `T-...` kodları ve süre sayaçları için `tabular-nums`). Tüm fontlarda tam Türkçe karakter (`ğ, ü, ş, ı, İ, ö, ç`) desteği doğrulanacaktır.
- **Tarih / Saat:** `Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', ... })` -> örn. `09 Aralık 2026, 21:00 (TSİ)`.
- **Para Birimi:** `Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' })` -> örn. `₺1.500,00` (henüz fiyat atanmamış paketlerde `"Fiyat yakında / Yönetici tarafından belirlenecek"` etiketi).

---

## 3. Kritik UX Akışları

1. **Kesintisiz Satın Alma Akışı:** Ziyaretçi giriş yapmadan "Satın Al"a basarsa `redirectTo` + `selectedProductSlug` korunarak `/giris` veya `/kayit` ekranına yönlendirilir; e-posta doğrulaması sonrası doğrudan sipariş onay adımına döner.
2. **Kalan Dakika Görünürlüğü:** Müşteri paneli üst barında veya Genel Bakış kartında `Kalan: 75 / 120 dk` görsel ilerleme çubuğu daima görünür.
3. **Randevu Seçici:** Yalnızca müşterinin kalan dakikasının yettiği süreler (30 / 60 dk) aktif gösterilir; TSİ saatleri net listelenir; mobilde tek elle tarih ve slot seçilebilir.
4. **AnyDesk Onayı:** Randevu ve destek oturumu öncesinde müşteriye basit AnyDesk bağlantı talimatı ve açık "Uzaktan Bağlantı İzni" onay kutusu sunulur.

---

## 4. SEO ve Arama Motoru Ayrımı

- **İndekslenen Rotalar:** Yalnızca `public` sayfalar. Dinamik `sitemap.xml`, `robots.txt` (`Disallow: /panel/`, `Disallow: /yonetim/`, `Disallow: /api/`), `<link rel="canonical">`, Open Graph ve `JSON-LD` (`Organization`, `Service`, `FAQPage`) şemaları sunulur.
- **İndekslenmeyen Rotalar:** `/panel/*`, `/yonetim/*`, `/giris`, `/kayit` hem `robots.txt` hem de HTTP `X-Robots-Tag: noindex, nofollow` başlığıyla engellenir.
