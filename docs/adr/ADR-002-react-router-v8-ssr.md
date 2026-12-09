# ADR-002: React Router v8 + Cloudflare Vite Plugin Seçimi

- **Durum:** Önerilen / Aşama 0
- **Tarih:** 2026-12-09
- **Bağlam:** POK'un hem SEO gerektiren herkese açık sayfaları hem de yoğun etkileşimli 14 menülü müşteri paneli ve 21 menülü yönetici paneli vardır.
- **Karar:** Astro veya saf Vite SPA yerine **React Router v8** (`React 19.2+`, `Vite 7+`, `Node 22.22+`) kullanılacaktır.
- **Gerekçe:** React Router v8 SSR ve statik prerendering ile SEO gereksinimini karşılar; aynı kod tabanında nested layout, loader/action ve zengin React UI bileşenleriyle 35 panel ekranı sorunsuz yönetilir.
- **Riskler & Önlem:** Saf HTML sayfalara göre JS bundle boyutu daha yüksektir; herkese açık sayfalarda gereksiz istemci JS'inden kaçınılır ve `X-Robots-Tag` ile panel rotaları indeksten ayrılır.
