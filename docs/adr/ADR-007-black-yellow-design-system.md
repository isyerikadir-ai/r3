# ADR-007: Siyah-Sarı Tasarım Kimliği ve Tailwind CSS v4 Token Mimarisi

- **Durum:** Kabul Edildi / Aşama 1
- **Tarih:** 2026-12-09
- **İlişkili Belgeler:** `docs/07_UI_UX_SARTNAMESI.md` (önceki açık renk paletini günceller)
- **Bağlam:** POK.COM.TR markası için modern, teknolojik, kurumsal ve yüksek kontrastlı koyu tema kararı alınmıştır.
- **Karar:** Tüm arayüzlerde birincil renk sistemi olarak siyah-sarı palet (`#0B0B0B` ana arka plan, `#171717` kart yüzeyi, `#222222` yükseltilmiş yüzey, `#FFD400` marka sarısı, `#FFFFFF` ana metin, `#A3A3A3` ikincil metin, `#303030` kenarlık) merkezi CSS değişkenleri (`:root` + Tailwind CSS v4 `@theme`) üzerinden yönetilecektir.
- **Tasarım Kuralları:**
  1. Sarı (`#FFD400`) yalnızca birincil aksiyon butonları, aktif vurgu ikonları ve kritik odak/etkileşim durumlarında kullanılır; yüzeyler sarıya boğulmaz.
  2. Sarı zemin üzerindeki metinler kontrast (WCAG AA) için `#0B0B0B` koyu siyah renktedir.
  3. Aşırı gradient, büyük gölgeler ve yapay animasyonlardan kaçınılır.
  4. Müşteri paneli ve yönetici paneli aynı tasarım tokenlarını kullanır ancak yönetici paneli belirgin üst şerit/etiket (`YÖNETİM MODU`) ile görsel olarak ayrılır.
