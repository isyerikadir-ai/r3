# POK.COM.TR — Shopier Geliştirici Uygulaması ve Ödeme Entegrasyonu Hazırlık Belgesi

> **Önemli Durum Notu:** Bu belge yalnızca hazırlık ve teknik başvuru rehberidir. Shopier Developer Portal üzerinden henüz herhangi bir uygulama başvurusu **yapılmamıştır** ve onay alınmış gibi **gösterilmemelidir**.

---

## 1. Mimari Ayrım: Tekil Mağaza PAT vs. OAuth 2.0 Uygulaması

Resmî Shopier dokümantasyonuna (`https://developer.shopier.com/docs/pats-and-apps` ve `https://developer.shopier.com/docs/oauth-20-flow`) göre iki ayrı model vardır:

1. **Personal Access Token (PAT) — POK'un Kendi Mağazası İçin Geçerli Model:**
   - POK kendi hizmetlerini (web tasarım, kurulum desteği, aylık 120 dk teknik destek) kendi Shopier mağazası üzerinden sattığı ve üçüncü taraf Shopier satıcılarına SaaS uygulama dağıtmadığı için temel entegrasyon **PAT + Shopier Checkout Ürün Bağlantısı + Webhook (`Shopier-Signature` HMAC-SHA256)** ile çalışır.
   - PAT yalnızca sunucu tarafında (`SHOPIER_PAT` ortam değişkeni — yerel `.env.local` veya Workers Secrets) tutulur; tarayıcıya veya Git deposuna asla yazılmaz.
2. **OAuth 2.0 Uygulaması ("UYGULAMA OLUŞTUR") — Yalnızca Mağaza Uygulaması Gerektiğinde:**
   - Yalnızca başka Shopier satıcılarının POK uygulamasını kendi mağazalarına yetkilendirmesi hedeflenirse gereklidir. Mevcut POK ticari modelinde zorunlu değildir; ancak gelecekte başvuru yapılması gerekirse aşağıdaki portal alanları kullanılmalıdır.

---

## 2. Shopier Developer Portal "UYGULAMA OLUŞTUR" Alan Hazırlığı

| Portal Alanı | Önerilen / Doğrulanan Değer | Durum / Not |
| :--- | :--- | :--- |
| **Uygulama Adı** | `POK Dijital Hizmet ve Destek Entegrasyonu` | Marka tutarlılığı (`POK`) |
| **Slogan** | `Web tasarım, kurulum ve teknik destek sipariş doğrulama sistemi` | Kısa ve açıklayıcı |
| **Uygulama Hakkında** | POK.COM.TR müşteri paneli ile Shopier mağaza siparişlerinin sunucu tarafında doğrulanması, sipariş numarası (`ORD-...`) eşleştirmesi ve iade durumlarının güvenli senkronizasyonu için kullanılan sunucu entegrasyonu. | Gerçek dışı vaat/referans içermez |
| **Özellik Başlıkları ve Açıklamaları** | 1. **Sunucu Tarafı Sipariş Doğrulama:** Webhook bildirimlerini REST API (`GET /orders/{id}`) üzerinden teyit eder.<br>2. **Sipariş Referans Eşleştirme:** `ORD-YYYY-XXXXXX` kodu, tutar ve para birimi (`TRY`) kontrolü yapar.<br>3. **İade Durumu Takibi:** Kısmi ve tam iade olaylarını denetim kaydıyla işler. | Kart verisi toplamaz/saklamaz |
| **Uygulama Mağazası'nda Listeleme** | **Listelenmeyen uygulama** *(Unlisted)* | Yalnızca POK'un kendi mağaza akışı için |
| **Redirect URI (Yönlendirme Adresi)** | `KULLANICI TARAFINDAN TAMAMLANACAK` (OAuth 2.0 kullanılacaksa `https://pok.com.tr/...` biçiminde HTTPS zorunludur) | PAT modelinde OAuth Redirect kullanılmaz |
| **Webhook Olay Bildirimleri** | **Webhook bildirimleri açık** — Notification URL: `https://pok.com.tr/api/webhooks/shopier` | Canlı alan adı aktifleştiğinde tanımlanacak |
| **Gerekli Olay Türleri** | `order.created`, `order.fulfilled`, `order.addressUpdated`, `refund.requested`, `refund.updated` | 5 sn içinde HTTP 200 gerektirir |
| **İzin Kapsamı (En Az Yetki İlkesi)** | **Gerekli olanlar:** `orders:read`, `refunds:read`, `products:read`, `shop:read` *(Gereksiz `write` izinleri: `products:write`, `shippings:write`, `discounts:write`, `shop:write`, `orders:write`, `refunds:write` istenmemelidir)* | Mevcut PAT geniş kapsamlıdır; üretimde minimum kapsamlı token önerilir |
| **İnternet Sitesi** | `https://pok.com.tr` | Proje alan adı |
| **E-posta Adresi** | `KULLANICI TARAFINDAN TAMAMLANACAK` | Sahte e-posta üretilmez |
| **Telefon Numarası** | `KULLANICI TARAFINDAN TAMAMLANACAK` | Sahte telefon üretilmez |
| **Uygulama İkonu** | `512x512 px` tam kare PNG/JPG (`KULLANICI TARAFINDAN TAMAMLANACAK`) | Portal görsel şartı |
| **Uygulama Görselleri** | 1–5 adet tanıtıcı ekran görüntüsü (`KULLANICI TARAFINDAN TAMAMLANACAK`) | Portal görsel şartı |

---

## 3. Mevcut Ortam ve Güvenlik Kontrolleri (Özet)

- `SHOPIER_PAT`: Yerel `.env.local` içinde tanımlandı (Git dışı); `https://api.shopier.com/v1/orders?limit=1` ve `GET /v1/webhooks` salt-okunur çağrılarında **HTTP 200** doğrulandı (`GET /v1/products` -> HTTP 403, `GET /v1/webhooks` -> 0 kayıtlı webhook).
- `SHOPIER_WEBHOOK_TOKEN`: Henüz tanımlı değil (canlı HTTPS webhook aboneliği henüz açılmadı).
- **Güvenlik Uyarısı:** Sohbet üzerinden paylaşılan PAT'ın üretim öncesi Shopier panelinden yenilenmesi (rotate edilmesi) önerilir.
