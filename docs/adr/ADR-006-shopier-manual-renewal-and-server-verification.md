# ADR-006: Shopier Sunucu Doğrulaması ve Manuel/Yarı Otomatik Aylık Yenileme

- **Durum:** Önerilen / Aşama 0
- **Tarih:** 2026-12-09
- **Bağlam:** Shopier satıcı API'si (PAT, REST `/v1`, Webhook HMAC-SHA256, `Refunds`) sunmakta; ancak üçüncü taraf satıcılara açık otomatik tekrarlayan kart çekimi (subscription billing) sunmamaktadır.
- **Karar:**
  1. Ödeme onayı yalnızca callback yönlendirmesiyle değil; `Shopier-Signature` HMAC-SHA256 doğrulaması + `GET /v1/orders/{id}` (`api_recheck`) + idempotent `payments` kaydıyla yapılacaktır.
  2. Aylık 120 dk destek yenilemeleri için dönem bitiminde otomatik yenileme hatırlatması ve yeni tekil Shopier ödeme bağlantısı üretilecektir.
- **Gerekçe:** Desteklenmeyen bir API fonksiyonunu varsaymak veya kart verisi saklamak hem teknik olarak imkânsız hem güvenlik açısından yasaktır.
