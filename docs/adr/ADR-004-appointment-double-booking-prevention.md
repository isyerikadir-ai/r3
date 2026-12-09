# ADR-004: Çift Rezervasyon Engelinde D1 Atomik Batch + Unique Kısıtı

- **Durum:** Önerilen / Aşama 0
- **Tarih:** 2026-12-09
- **Bağlam:** Aynı randevu saatini iki müşterinin aynı anda alması kesinlikle engellenmelidir.
- **Karar:** İlk sürümde Durable Objects eklenmeden **30 dakikalık sabit slotlar + `UNIQUE(slot_start_utc)` + `env.DB.batch()`** atomik rezervasyon mekanizması kullanılacaktır.
- **Gerekçe:** D1 tek-yazıcı SQLite mimarisiyle çalışır; `batch()` içindeki ekleme `UNIQUE` ihlalinde tüm işlemi atomik geri alır. 60 dakikalık randevular ardışık 2 slotu tek batch'te kilitler. Gereksiz Durable Objects karmaşıklığı ve maliyeti eklenmez.
- **Gözden Geçirme Koşulu:** Gelecekte çok sayıda eşzamanlı destek uzmanı ve canlı WebSocket takvim kilitlemesi gerekirse SQLite-backed Durable Objects'e geçilebilir.
