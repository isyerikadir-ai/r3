# 06 — Güvenlik Şartnamesi (OWASP ASVS v5.0 & KVKK)

**Temel Referans:** OWASP Application Security Verification Standard (ASVS) v5.0 (Seviye 2 hedefi — PII ve ödeme verisi işleyen iş uygulaması)
**Ek Referanslar:** 6698 sayılı KVKK, 18 Şubat 2026 tarihli 2026/347 sayılı KVKK İlke Kararı

---

## 1. OWASP ASVS v5.0 Kontrol Matrisi

| ASVS v5.0 Alanı | Gereksinim | POK Uygulaması |
| :--- | :--- | :--- |
| **V6 Kimlik Doğrulama** | Güçlü parola hashleme, credential stuffing ve brute-force koruması, güvenli kurtarma | `scryptSync` (`nodejs_compat`) veya eşdeğer güvenli KDF; zayıf parola/ihlal kontrolü; tek kullanımlık SHA-256 hash'lenmiş doğrulama/sıfırlama token'ları; **yönetici rolü için TOTP MFA zorunlu** |
| **V7 Oturum Yönetimi** | Yüksek entropili oturum token'ı, zaman aşımı, CSRF savunması | `HttpOnly`, `Secure`, `SameSite=Lax` çerezler; idle + mutlak oturum süresi; şifre değişiminde tüm aktif oturumların iptali |
| **V4 API & Erişim Kontrolü** | Nesne düzeyinde yetkilendirme (BOLA/IDOR önleme), şema doğrulama | Her sorguda `WHERE customer_id = ?`; tahmin edilebilir `M-100001` veya `ORD-...` kodları tek başına erişim anahtarı olamaz; Zod ile strict payload doğrulama (mass assignment engeli) |
| **V5 Dosya İşleme & R2** | Uzantı, MIME, magic-byte doğrulaması; çalıştırma engeli | Yalnızca izinli uzantılar (`png`, `jpg`, `webp`, `pdf`, `txt`, `log`, `zip` — yapılandırılabilir); dosya başlığı (magic bytes) kontrolü; SVG varsayılan kapalı (XSS riski); **R2 bucket tamamen private**; indirmede `Content-Disposition: attachment` ve `X-Content-Type-Options: nosniff` |
| **SQL Injection & XSS** | Parametreli sorgu, CSP ve çıktı kodlama | Drizzle ORM parametreli sorguları; ham SQL birleştirme yasağı; katı `Content-Security-Policy` (nonce/hash tabanlı, `object-src 'none'`, `frame-ancestors 'none'`) |
| **Webhook & Ödeme Güvenliği** | İmzalı doğrulama, tekrar saldırısı (replay) ve idempotency | Shopier raw body HMAC-SHA256 (`timingSafeEqual`) + Shopier API `api_recheck` + `payments.idempotency_key` benzersiz kısıtı |

---

## 2. Zorunlu HTTP Güvenlik Başlıkları

Tüm Worker yanıtlarında güvenlik ara katmanı (middleware) aşağıdaki başlıkları uygular:

```text
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
Content-Security-Policy: default-src 'self'; script-src 'self' https://challenges.cloudflare.com 'nonce-...'; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'self'; form-action 'self' https://www.shopier.com; frame-ancestors 'none'
```

*(Müşteri paneli, giriş/kayıt ve yönetici rotaları ek olarak `X-Robots-Tag: noindex, nofollow` taşır.)*

---

## 3. Rate Limiting ve Bot Koruması (Free Plan Uyumlu)

- **Cloudflare Turnstile (Ücretsiz, sınırsız doğrulama):** Kayıt, giriş (arka arkaya hatalı denemeden sonra veya her zaman), şifre sıfırlama ve iletişim formlarında zorunlu sunucu tarafı `siteverify` doğrulaması.
- **Cloudflare WAF / Rate Limiting:** Ücretsiz planda mevcut 1 adet WAF Rate Limiting kuralı `/api/auth/*` ve `/api/webhooks/*` dışı hassas uçları kaba kuvvetten korur; uygulama içi hafif D1/hafıza tabanlı başarısız giriş sayacı (`email` + `ip_hash`) ek koruma sağlar.

---

## 4. Hassas Veri, Parola Saklamama ve Şifreleme Kuralları

1. **Müşteri Altyapı Parolaları:** Müşterinin alan adı, hosting veya e-posta paneli şifreleri veritabanında açık metin olarak **kesinlikle saklanmaz**. Kurulum desteğinde geçici alt kullanıcı/yetki devri veya AnyDesk üzerinden müşterinin kendi ekranında giriş yapması yöntemi izlenir.
2. **AnyDesk Kuralları:** Müşteri onayı (`consent_records`) olmadan uzak bağlantı başlatılmaz; oturum sırasında girilen şifreler destek notlarına yazılmaz.
3. **Secret Yönetimi:** Tüm API anahtarları yalnızca `wrangler secret put` ile Workers Secrets içinde tutulur; istemci bundle'ına asla `VITE_*` ön ekiyle gizli bilgi sızdırılmaz.
4. **Hata Mesajları:** Kullanıcıya hiçbir zaman stack trace, SQL hatası veya iç binding adı dönülmez; `requestId` ile `audit_logs`/log korelasyonu sağlanır.

---

## 5. KVKK Teknik Uyum Kontrolleri

- **Aydınlatma ve Açık Rıza Ayrımı (2026/347 Sayılı İlke Kararı):** Kayıt ve form ekranlarında "Aydınlatma Metni" bilgilendirme olarak sunulur; açık rıza gerektiren işlemler (varsa yurt dışı aktarım / ticari ileti vb.) için önceden işaretlenmemiş ayrı onay kutuları kullanılır ve `consent_records` tablosunda belge sürümüyle saklanır.
- **Yurt Dışına Veri Aktarımı Gerçekliği:** Cloudflare (edge/D1/R2), WhatsApp (Meta) ve AnyDesk kullanımı aydınlatma metinlerinde gizlenmez; gerçek altyapı akışı şeffaf biçimde belirtilir (ayrıntılar `12_HUKUKI_UYUM_NOTLARI.md` içindedir).
