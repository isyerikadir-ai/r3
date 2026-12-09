# POK.COM.TR — Web Tasarım, Kurulum ve Uzaktan Teknik Destek Platformu

Bu depo, **POK.COM.TR** platformunun araştırma, mimari tasarım, güvenlik şartnamesi ve aşamalı geliştirme belgelerini içerir.

## Mevcut Durum: Aşama 0 (Araştırma ve Teknik Şartname)

> **Not:** Henüz uygulama kodlamasına başlanmamıştır. Aşama 0 kapsamında tüm teknik araştırmalar, mimari karar kayıtları (ADR) ve 13 adet şartname dokümanı hazırlanmıştır.

## Doküman Dizini (`docs/`)

1. [01_PROJE_GEREKSINIMLERI.md](docs/01_PROJE_GEREKSINIMLERI.md) — İş modeli, kapsam, kullanıcı rolleri ve fonksiyonel gereksinimler
2. [02_TEKNIK_MIMARI.md](docs/02_TEKNIK_MIMARI.md) — Cloudflare mimarisi, ortam izolasyonu, katmanlar ve veri akışları
3. [03_TEKNOLOJI_KARSILASTIRMASI.md](docs/03_TEKNOLOJI_KARSILASTIRMASI.md) — React Router v8, Astro, Vite SPA, Drizzle, Better Auth karşılaştırmaları ve topluluk/resmî kaynak doğrulamaları
4. [04_VERITABANI_SEMASI.md](docs/04_VERITABANI_SEMASI.md) — Cloudflare D1 tablo şemaları, ilişkiler, indeksler, benzersiz kısıtlar ve migration stratejisi
5. [05_API_TASARIMI.md](docs/05_API_TASARIMI.md) — API uç noktaları, yetkilendirme kuralları, hata şeması ve webhook/cron uçları
6. [06_GUVENLIK_SARTNAMESI.md](docs/06_GUVENLIK_SARTNAMESI.md) — OWASP ASVS v5.0 uyumu, oturum/parola güvenliği, R2 erişim kontrolü ve ödeme güvenliği
7. [07_UI_UX_SARTNAMESI.md](docs/07_UI_UX_SARTNAMESI.md) — Herkese açık sayfalar, müşteri/yönetici panelleri, tasarım sistemi ve SEO ayrımı
8. [08_SHOPIER_ENTEGRASYONU.md](docs/08_SHOPIER_ENTEGRASYONU.md) — Shopier resmî API imkânları, imza doğrulama, sipariş yaşam döngüsü ve yenileme akışı
9. [09_DESTEK_VE_RANDEVU.md](docs/09_DESTEK_VE_RANDEVU.md) — Destek talepleri, WhatsApp Business/Cloud API geçişi, AnyDesk süreci, randevu ve 120 dk sayaç mimarisi
10. [10_TEST_PLANI.md](docs/10_TEST_PLANI.md) — Fonksiyonel, güvenlik (OWASP) ve performans/eşzamanlılık test planı
11. [11_MALIYET_VE_LIMITLER.md](docs/11_MALIYET_VE_LIMITLER.md) — Cloudflare Free/Paid plan limitleri, Email Sending ve üçüncü taraf maliyet analizi
12. [12_HUKUKI_UYUM_NOTLARI.md](docs/12_HUKUKI_UYUM_NOTLARI.md) — KVKK (2026/347 İlke Kararı dahil), GVK Mükerrer 20/B, NACE Rev. 2.1, ETBİS, KEP ve mesafeli hizmet sözleşmesi notları
13. [13_GELISTIRME_YOL_HARITASI.md](docs/13_GELISTIRME_YOL_HARITASI.md) — Aşama 1–10 geliştirme planı, bağımlılıklar ve eksik kullanıcı kararları

## Mimari Karar Kayıtları (`docs/adr/`)

- [ADR-001](docs/adr/ADR-001-cloudflare-workers-static-assets.md) — Workers Static Assets seçimi (Pages yerine)
- [ADR-002](docs/adr/ADR-002-react-router-v8-ssr.md) — React Router v8 + Cloudflare Vite Plugin seçimi
- [ADR-003](docs/adr/ADR-003-d1-drizzle-better-auth.md) — D1 + Drizzle ORM + Better Auth (Workers CPU uyarlamasıyla)
- [ADR-004](docs/adr/ADR-004-appointment-double-booking-prevention.md) — D1 atomik `batch()` + benzersiz kısıt ile çift rezervasyon engeli
- [ADR-005](docs/adr/ADR-005-email-sending-abstraction.md) — Değiştirilebilir e-posta sağlayıcı soyutlaması
- [ADR-006](docs/adr/ADR-006-shopier-manual-renewal-and-server-verification.md) — Shopier sunucu doğrulaması ve manuel/yarı otomatik aylık yenileme
