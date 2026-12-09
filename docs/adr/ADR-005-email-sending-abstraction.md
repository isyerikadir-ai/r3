# ADR-005: Değiştirilebilir E-posta Sağlayıcı Soyutlaması

- **Durum:** Önerilen / Aşama 0
- **Tarih:** 2026-12-09
- **Bağlam:** Cloudflare Email Sending Free planda yalnızca hesapta doğrulanmış adreslere gönderim yapar; rastgele müşteri adreslerine gönderimde `E_RECIPIENT_PLAN_RESTRICTED` hatası döner.
- **Karar:** Tüm e-posta gönderimleri `IEmailProvider` arayüzü arkasında soyutlanacaktır (`CloudflareEmailProvider` + gelecek harici HTTP sağlayıcı adaptörü).
- **Gerekçe:** Geliştirme/Staging aşamalarında Free plan ile doğrulanmış test alıcılarına sıfır maliyetle gönderim yapılır; canlıya geçerken Workers Paid ($5/ay, 3.000 e-posta dahil) veya alternatif işlemsel e-posta sağlayıcısına kod değiştirmeden yalnızca yapılandırma ile geçilebilir.
