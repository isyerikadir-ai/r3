# ADR-008: Yerel Öncelikli Geliştirme Sırası ve Cloudflare Servis Soyutlaması

- **Durum:** Kabul Edildi / Aşama 1
- **Tarih:** 2026-12-09
- **İlişkili Belgeler:** `docs/02_TEKNIK_MIMARI.md`, `docs/13_GELISTIRME_YOL_HARITASI.md`, `ADR-001`, `ADR-002`
- **Bağlam:** Aşama 0 sonrası geliştirme sırası değiştirilmiş; önce yerel frontend, tasarım sistemi, sayfalar ve panellerin geliştirilmesine, Cloudflare Workers / D1 / R2 / Email / Turnstile / DNS kurulumunun ise Aşama 7'ye bırakılmasına karar verilmiştir.
- **Karar:**
  1. Aşama 1–6 boyunca uygulama standart web teknolojileriyle (**React 19+**, **React Router v8**, **Vite 7+**, **TypeScript**, **Tailwind CSS v4**) yerel geliştirme sunucusunda çalıştırılacaktır.
  2. `@cloudflare/vite-plugin`, `wrangler`, D1, R2 ve Turnstile bağlamları henüz projeye zorunlu bağımlılık olarak eklenmeyecek; bunun yerine veri erişimi, kimlik doğrulama, e-posta, dosya depolama ve ödeme işlemleri arayüz (`interface` / service port) arkasında soyutlanacaktır.
  3. Gerçek backend kurulana kadar gösterilen tüm veriler (müşteri no `M-100001`, siparişler, dakikalar, randevular, yönetici tabloları) açıkça **"Örnek / Demo Veri"** etiketiyle işaretlenmiş mock veri kaynaklarından okunacaktır.
  4. **Runtime Gereksinimi:** React Router v8 (Node 22.22+ gerektirir) için yerel geliştirme ortamında **Node.js 24 LTS** (veya >= 22.22) kullanılacaktır; Ubuntu `apt` deposundaki `18.19.1` sürümü uyumsuz olduğu için kullanılmaz.
- **Sonuçlar:** Aşama 7'de Cloudflare Workers adapter ve D1/R2 implementasyonları mevcut servis arayüzlerine takıldığında frontend ve sayfa katmanında yeniden yazım gerekmez.
