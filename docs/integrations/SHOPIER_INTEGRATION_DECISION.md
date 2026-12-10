# POK.COM.TR — Shopier Entegrasyon Kararı ve Teknik Doğrulama Belgesi

**Tarih:** 2026-12-09
**Aşama:** Aşama 5 — Shopier Entegrasyonu ve Gerçek Sipariş Akışı
**Resmî İncelenen Kaynaklar:**
- `https://developer.shopier.com/`
- `https://developer.shopier.com/docs/overview`
- `https://developer.shopier.com/docs/pats-and-apps`
- `https://developer.shopier.com/docs/creating-and-using-pats`
- `https://developer.shopier.com/reference`
- `https://developer.shopier.com/reference/webhook-configuration`
- `https://developer.shopier.com/reference/post-webhooks`
- `https://developer.shopier.com/reference/the-order-model`
- `https://developer.shopier.com/reference/the-product-model`
- `https://developer.shopier.com/reference/the-refund-model`
- `https://developer.shopier.com/reference/get-orders`
- `https://developer.shopier.com/reference/post-refunds`
- `https://developer.shopier.com/reference/rate-limits`
- `https://help.shopier.com/help/shopier-api-nedir`

---

## 1. Seçilen Resmî Entegrasyon Yöntemi

POK.COM.TR kendi tekil Shopier mağazası üzerinden satış yapacağı ve üçüncü taraf satıcılara Shopier App Store uygulaması dağıtmayacağı için:

- **Kimlik Doğrulama:** **Personal Access Token (PAT)** (`Authorization: Bearer <SHOPIER_PAT>`) — Shopier hesabında **2FA (İki Adımlı Doğrulama)** zorunludur ve PAT yalnızca kendi hesabına erişen tekil sunucu entegrasyonları için resmî olarak belgelenmiştir.
- **API Taban Adresi:** `https://api.shopier.com/v1/`
- **Hız Limiti (Rate Limit):** Uygulama-kullanıcı çifti başına 60 saniyelik kayan pencerede **200 istek/dakika** (`429 Too Many Requests` + `Retry-After`).
- **Gerçek Zamanlı Bildirim + Sunucu Doğrulaması:** Shopier Webhook abonelikleri + HMAC-SHA256 `Shopier-Signature` doğrulaması + `GET /orders/{id}` ile sunucu tarafı ödeme durumu ve tutar doğrulaması.

---

## 2. Resmî Belgelerden Doğrulanan Endpoint ve Veri Modelleri

| Yetenek | Resmî Endpoint / Mekanizma | Belgelenen Alanlar ve Durumlar |
| :--- | :--- | :--- |
| **Sipariş Listeleme** | `GET /v1/orders` | `dateStart`, `dateEnd`, `fulfillmentStatus` (`fulfilled`/`unfulfilled`), `refundType` (`none`/`partial`/`full`) |
| **Tekil Sipariş Doğrulama** | `GET /v1/orders/{id}` | `id`, `status` (`fulfilled`/`unfulfilled`), `paymentStatus` (`paid`/`unpaid`), `currency` (`TRY`/`USD`/`EUR`), `paymentMethod` (`debitCard`/`creditCard`), `totals.total`, `shippingInfo.email`, `note` ("Buyer's order note"), `lineItems[]` (`productId`, `title`, `quantity`, `price`, `total`), `returns[]` |
| **Ürün Bilgisi ve Checkout URL** | `GET /v1/products`, `GET /v1/products/{id}` | `id`, `title`, `url` (ör. `https://www.shopier.com/696547`), `type` (`physical`/`digital`), `priceData.price`, `priceData.currency`, `customNote` (checkout sırasında alıcıya gösterilen satıcı notu ipucu) |
| **İadeler** | `GET /v1/refunds`, `GET /v1/refunds/{id}`, `POST /v1/refunds` | İade `status`: `waiting`, `failed`, `succeeded`; `orderId`, `amount`, `currency`, `note`, `dateCreated`, `dateRefunded` |
| **Webhook Aboneliği** | `POST /v1/webhooks`, `GET /v1/webhooks`, `DELETE /v1/webhooks/{id}` | Olaylar: `order.created`, `order.fulfilled`, `order.addressUpdated`, `product.created`, `product.updated`, `refund.requested`, `refund.updated`. `token` yalnızca ilk `POST /webhooks` yanıtında döner. |
| **Webhook Güvenliği** | `Shopier-Signature` HTTP başlığı | Ham gövde (raw body) + `token` ile **HMAC-SHA256 (HS256)**. Handler **HTTPS** olmalı ve **5 saniye içinde HTTP 200** dönmelidir; aksi halde Shopier 1 dk → 72 saat arasında toplam **9 kez** yeniden dener. |

---

## 3. Resmî Belgelerde Bulunmayan / Varsayılmayacak Özellikler

1. **Keyfi Tutarlı / Gizli Metadata Taşıyan Dinamik Ödeme Oturumu (Checkout Session API):**
   Shopier REST API v1'de, harici bir sepetteki `ORD-2026-XXXXXX` kimliğini gizli metadata olarak gömüp `url` üzerinden webhook'a garanti geri döndüren resmî bir Checkout Session veya undocumented query parametresi (`?pok_order_id=...` vb.) **belgelenmemiştir**.
2. **Otomatik Tekrarlayan Kart Çekimi (Recurring Billing API):**
   Belgelenmiş otomatik aylık kart çekimi API'si yoktur. Aylık 120 dk teknik destek paketi yenilemeleri her dönem yeni sipariş ve yeni doğrulanmış ödeme ile yürütülür.
3. **Kart Bilgisi İşleme:**
   POK hiçbir koşulda kart numarası, CVV veya son kullanma tarihi toplamaz ya da saklamaz.

> **Önemli Not (Hesap Doğrulaması):** Bu aşama geliştirme sürecinde POK'un canlı Shopier mağaza PAT veya Webhook Token erişimi ortamda tanımlı değildir. Bu nedenle canlı Shopier API çağrıları gerçek hesap bilgileri girilene kadar `ShopierApiClient` servis arayüzü arkasında tutulur; mevcut doğrulama fixture/mock birim testleriyle yapılır ve canlı entegrasyon yapılmış gibi raporlanmaz.

---

## 4. POK Sipariş Oluşturma, Yönlendirme ve Güvenli Eşleştirme Mimarisi

### 4.1. Sipariş Oluşturma ve Ödeme Sayfasına Yönlendirme
1. Müşteri `/paketler` veya `/panel/ek-hizmetler` üzerinden paket seçer; giriş yapmamışsa seçim `?secim=<slug>` ile `/giris` sonrasında korunur.
2. Sunucu (`POST /paketler` veya `POST /panel/siparisler`):
   - Aktif ve e-postası doğrulanmış müşteri oturumunu doğrular.
   - Hizmet paketinin aktif olduğunu, TL fiyatının tanımlı olduğunu ve yönetici tarafından geçerli bir `shopierCheckoutUrl` (`https://www.shopier.com/...`) eklendiğini doğrular. Eksikse **asla sahte ödeme başlatmaz**, net durum açıklaması gösterir.
   - İstemciden gelen fiyat/tutar alanlarını yoksayar; veritabanındaki güncel paket kaydından tam sayı **kuruş (`priceKurus`)** hesabıyla kalıcı `service_product_snapshots` + `orders` + `order_items` (ve geriye dönük uyumlu `shopier_orders` referansı) oluşturur. Başlangıç durumu: `pending_payment`.
   - Müşteriye benzersiz `ORD-2026-XXXXXX` sipariş referansını gösterir ve Shopier ödeme ekranındaki **"Sipariş Notu" (`note`)** alanına bu kodu yazması yönlendirmesiyle yönetici tarafından tanımlı Shopier ürün URL'sine yönlendirir (belgelenmemiş URL parametresi eklenmez).

### 4.2. Webhook + API Çift Doğrulaması
1. Shopier webhook ucu (`POST /api/webhooks/shopier`):
   - Üretim/staging ortamında HTTPS dışındaki istekleri (`x-forwarded-proto` / URL protokolü kontrolü) reddeder.
   - Ham request body'yi JSON parse etmeden byte/string olarak okur.
   - `Shopier-Signature` başlığını `SHOPIER_WEBHOOK_TOKEN` ile HMAC-SHA256 + `crypto.timingSafeEqual` kullanarak doğrular (geçersiz/eksik imza -> `401`/`403`, audit log).
   - Olayı benzersiz anahtarıyla (`eventDeliveryKey` = `eventType:shopierOrderId:payloadHash` veya olay kimliği) `shopier_webhook_events` tablosuna idempotent olarak yazar; aynı olay tekrar geldiğinde `duplicate` olarak işaretleyip hak tanımadan `HTTP 200` döner.
2. `order.created` tek başına `paid` kabul edilmez:
   - Yapılandırılmış PAT varsa `GET https://api.shopier.com/v1/orders/{shopierOrderId}` çağrısı ile sipariş durumu sunucudan teyit edilir (`paymentStatus === "paid"`, `currency === "TRY"`, `totals.total` kuruş çevrimi).
   - Tarayıcı dönüş URL'si parametreleri (`?payment=success` vb.) **kesinlikle ödeme kanıtı kabul edilmez**; yalnızca bilgi gösterilir (`awaiting_verification`).

### 4.3. Sıkı Otomatik Eşleştirme vs. Yönetici İncelemesi (`review_required`)
Aynı müşteri aynı paketi aynı tutarla birden fazla kez satın alabileceği için **yalnızca e-posta + tutar eşleşmesiyle asla otomatik onay verilmez**.

Otomatik `paid` onayı ve hak/proje açılışı **yalnızca tüm şu koşullar birlikte sağlanırsa** gerçekleşir:
- Shopier siparişinin `paymentStatus` değeri resmî API doğrulamasında `paid` ise,
- Shopier siparişinin `note` alanında benzersiz `ORD-\d{4}-\d{6}` POK sipariş kodu bulunuyorsa,
- Bu `ORD-...` kodlu POK siparişi henüz `paid`/`cancelled`/`refunded` değilse,
- Tutar (`amountKurus`) ve para birimi (`TRY`) birebir eşleşiyorsa,
- Shopier alıcı e-postası POK müşterisinin e-postasıyla uyuşuyorsa,
- İlgili POK paketinde `shopierProductRef` tanımlıysa Shopier `lineItems` içinde o ürün kimliği yer alıyorsa,
- Bu `shopierOrderId` daha önce başka bir `payments` / `orders` kaydında kullanılmamışsa.

Bu koşullardan herhangi biri eksikse (ör. alıcı notu boşsa, farklı e-posta ile alındıysa, tutar farklıysa veya belirsiz adaylar varsa):
- Gelen webhook/Shopier siparişi otomatik onaylanmaz;
- İlgili POK siparişi (veya eşleşmemiş Shopier kaydı) **`review_required`** durumuna düşer ve yönetici panelindeki **Shopier Ödemeleri / Sipariş İnceleme** kuyruğunda görünür.
- Yönetici Shopier REST API'den doğruladığı detayla siparişi seçilen POK siparişine/müşterisine bağlar, karar gerekçesini girer ve işlem `audit_logs` + `payments` kayıtlarına işlenir.

---

## 5. Gerekli Ortam Değişkenleri ve Hesap Ayarları

| Değişken | Amaç | Nerede Saklanır |
| :--- | :--- | :--- |
| `SHOPIER_PAT` | Shopier REST API v1 Bearer erişim anahtarı (sunucu tarafı) | `.env.local` / Cloudflare Workers Secrets |
| `SHOPIER_WEBHOOK_TOKEN` | `Shopier-Signature` HMAC-SHA256 doğrulama sırrı | `.env.local` / Cloudflare Workers Secrets |
| `SHOPIER_WEBHOOK_ENFORCE_HTTPS` | HTTPS zorunluluğu (üretimde `true`, yalnızca lokal testte `false`) | Ortam yapılandırması |
| `SHOPIER_API_BASE_URL` | Opsiyonel API taban adresi (varsayılan `https://api.shopier.com/v1`) | Ortam yapılandırması |

Shopier Satıcı Hesabında Yapılacak Ayarlar (Canlıya Geçiş Öncesi):
1. Shopier hesabında **2FA** etkinleştirilir ve **Kişisel Erişim Anahtarı (PAT)** oluşturulur (kendi tekil mağazası için OAuth App Store uygulaması zorunlu değildir).
2. Her POK paketi Shopier mağazasında dijital/hizmet ürünü olarak açılır; ürün `url` (`https://www.shopier.com/...`) ile `shopierProductRef` (Ürün ID) değerleri POK Yönetici Paneli → Paketler ekranına girilir. Müşteri ödeme ekranında (`panel/siparisler/:id`) gördüğü `ORD-YYYY-XXXXXX` kodunu Shopier ödeme formundaki sipariş notu alanına yazar. **Önemli doğrulama kuralı:** Shopier ürün ayarlarındaki `customNote` (özel not istemi) alanı ile `GET /v1/orders/{id}` yanıtındaki `note` alanının birebir aynı şekilde doldurulduğu gerçek bir canlı/test siparişi alınmadan doğrulanmış sayılmaz. Referans kodu eksik, format dışı veya birden fazla ise otomatik hizmet hakkı tanımlanmaz; kayıt `review_required` kuyruğuna alınır. *(Not: `GET /products` API'si mağaza iznine bağlı olarak `403` dönse bile, yönetici panelinden manuel tanımlanan ürün ID + checkout URL ile ödeme ve `GET /orders/{id}` doğrulaması ayrıştırılmıştır.)*
3. Canlı HTTPS adresi yayına alındığında PAT ile doğrudan `POST https://api.shopier.com/v1/webhooks` çağrısı yapılarak `order.created`, `order.fulfilled`, `order.addressUpdated`, `refund.requested`, `refund.updated` olayları `https://pok.com.tr/api/webhooks/shopier` hedefine kaydedilir:
   - Örnek istek gövdesi: `{ "event": "order.created", "url": "https://pok.com.tr/api/webhooks/shopier" }`
   - İlk başarılı `POST /v1/webhooks` yanıtında dönen **`token`** değeri sonraki `GET /webhooks` listelemelerinde gizlenebileceği için **yalnızca** `SHOPIER_WEBHOOK_TOKEN` (Workers Secret / `.env.local`) içine kaydedilir.
   - **Durum:** Canlı HTTPS uç noktası henüz deploy edilmediği için webhook aboneliği henüz oluşturulmamıştır.

---

## 6. Checkout Modeli ve Teknik Değerlendirme

1. **Mevcut Checkout Modeli (Dinamik Ödeme Oturumu Değildir):**
   - POK, Shopier REST API üzerinden dinamik bir ödeme oturumu (checkout session) **oluşturmaz**.
   - Bunun yerine satıcı Shopier mağazasında paket ürünlerini önceden tanımlar; müşteri POK'ta oluşturduğu `ORD-YYYY-XXXXXX` siparişinin ardından pakete ait sabit `shopierCheckoutUrl` (`https://www.shopier.com/...`) bağlantısına yönlendirilir.
   - Ödeme sonrası Shopier REST API (`GET /v1/orders/{id}` + PAT) ile sipariş okunur ve sipariş notundaki benzersiz `ORD-YYYY-XXXXXX` kodu, tutar, para birimi (`TRY`) ve `lineItems[].productId` (`shopierProductRef`) doğrulanarak eşleştirilir.
2. **Klasik API Key / API Secret Ödeme SDK Seçeneği Hakkında:**
   - Shopier'in güncel resmî geliştirici dokümantasyonu (`developer.shopier.com`) **REST API v1 + PAT / OAuth2 + Webhook (`Shopier-Signature`)** mimarisini esas almaktadır.
   - Eski/klasik `API Key + API Secret` tabanlı form POST / PHP SDK akışı ayrı ve eski nesil bir entegrasyon yaklaşımıdır; POK'un Workers/TypeScript mimarisinde mevcut **PAT + REST API v1** yapısı korunmuştur.
3. **Sabit Fiyatlı Paket Bağlantısı Modelinin Yeterliliği:**
   - POK hizmet paketleri sabit fiyatlı (`priceKurus`) tanımlandığı için önceden oluşturulan Shopier ürün bağlantıları teknik olarak yeterlidir. Ancak **iki kritik koşula** bağlıdır: (a) Yönetici panelindeki `TRY` fiyatı ile Shopier mağazasındaki ürün fiyatının aynı tutulması ve (b) gerçek bir test siparişiyle `ORD-YYYY-XXXXXX` sipariş notu aktarımının uçtan uca doğrulanması.
