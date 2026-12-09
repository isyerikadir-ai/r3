# ADR-003: Cloudflare D1 + Drizzle ORM + Better Auth (Workers Uyarlamalı)

- **Durum:** Önerilen / Aşama 1'de CPU Testine Tabi
- **Tarih:** 2026-12-09
- **Bağlam:** D1 serverless SQLite mimarisi `BEGIN/COMMIT` desteklemez; Workers Free planında istek başına 10 ms CPU sınırı vardır.
- **Karar:** Veri erişiminde **Drizzle ORM**, kimlik doğrulamada **Better Auth** (istek başına `createAuth(env)` fabrikası ve `node:crypto.scryptSync` özel hashleyici ile) kullanılacaktır.
- **Gerekçe:** Better Auth e-posta doğrulama, şifre sıfırlama, oturum ve MFA altyapısını hazır sunar. Ancak saf JS `scrypt` Workers Free 10 ms CPU limitini aşabildiği ve global singleton 33 sn donma yaratabildiği için per-request fabrika ve native `node:crypto` zorunludur.
- **Çıkış Planı:** Aşama 1 canlı Staging Workers Free testinde 10 ms CPU limiti aşılırsa Workers Paid ($5/ay — 30 sn CPU) geçişi önerilecektir; güvenlik nedeniyle zayıf hash'e düşülmeyecektir.
