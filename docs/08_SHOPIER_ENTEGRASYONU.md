# 08 — Shopier Entegrasyonu Şartnamesi

**Resmî Kaynaklar:** `https://appstore.shopier.com/developer` ve `https://developer.shopier.com`
**Temel Kural:** Resmî API'de bulunmayan hiçbir fonksiyon varmış gibi kodlanmaz; ödeme başarı dönüş URL'si tek başına ödeme kanıtı sayılmaz.

---

## 1. Resmî Shopier API Yeteneklerinin Doğrulanması

Yapılan teknik inceleme ve dokümantasyon/SDK doğrulaması sonucunda:

| Özellik | Durum | POK Tasarımındaki Karşılığı |
| :--- | :--- | :--- |
| **Kimlik Doğrulama (PAT & OAuth 2.0)** | **Destekleniyor:** Tekil mağaza entegrasyonları için Kişisel Erişim Anahtarı (Personal Access Token — Bearer); App Store çoklu mağaza için OAuth 2.0 | POK kendi tek Shopier mağazasını bağlayacağı için **PAT** (`SHOPIER_PAT` Workers Secret) kullanılır |
| **REST Sipariş / Ürün / Ödeme Sorgulama** | **Destekleniyor (`api.shopier.com/v1`):** Sipariş listeleme/detay (`orders`), ürün yönetimi, ödeme/bakiye raporları (`payouts`) | Sunucu tarafında `api_recheck` doğrulaması ve Cron uzlaşması için kullanılır |
| **Webhook & İmza Doğrulaması** | **Destekleniyor:** REST Webhooks (`Shopier-Signature` HMAC-SHA256 başlığı) + geleneksel OSB (`res` + `hash` HMAC-SHA256) ve Callback POST (`random_nr + platform_order_id + total_order_value + currency`) | Webhook raw gövdesi HMAC-SHA256 ile doğrulanır; ardından `orders/get` ile çift teyit yapılır |
| **İade İşlemleri (`Refunds API`)** | **Destekleniyor:** İade oluşturma ve listeleme | Yönetici paneli iade akışında **önce mevcut iade/sipariş durumu sorgulanır** (500/timeout durumunda mükerrer iade riskini önlemek için) |
| **Otomatik Tekrarlayan Kart Çekimi (Recurring Billing API)** | **DESTEKLENMİYOR:** Shopier standart üye işyerlerine kendi müşterilerinden otomatik aylık kart çekimi yapan bir abonelik API'si sunmaz (yalnızca Shopier'in kendi dükkan temaları içindir) | **Zorunlu Tasarım:** İlk sürümde aylık 120 dk destek paketi için dönem bitiminde müşteriye yenileme hatırlatması ve **yeni tekil ödeme bağlantısı** üretilir |

---

## 2. Uçtan Uca Satın Alma ve Doğrulama Akışı

```mermaid
sequenceDiagram
    participant C as Müşteri Tarayıcı
    participant W as POK Worker (D1)
    participant S as Shopier Checkout & API

    C->>W: 1. Hizmeti seç & "Satın Al"
    alt Oturum yok / E-posta doğrulanmamış
        W-->>C: Giriş/Kayıt'a yönlendir (ürün seçimi korunur)
    end
    C->>W: 2. POST /api/panel/checkout/initiate
    W->>D1: 3. Benzersiz ORD-2026-xxxxxx oluştur (status=pending, random_nr)
    W-->>C: 4. Shopier ödeme URL/form verisi dön
    C->>S: 5. Shopier ekranında kartla ödeme yap (POK kart görmez)
    S-->>C: 6. Callback POST -> /api/payments/shopier/callback
    C->>W: Callback verisi ilet
    S->>W: 7. Server-to-Server Webhook POST /api/webhooks/shopier
    W->>W: 8. HMAC-SHA256 imza doğrulama (timingSafeEqual)
    W->>S: 9. API Recheck: GET orders/{id} (PAT ile durum & tutar kontrolü)
    W->>D1: 10. db.batch(): payments (idempotency_key) + order paid + entitlement/project aç
    W-->>S: 200 OK
```

---

## 3. Güvenlik ve İdempotency Kuralları

1. **Çift Katmanlı Doğrulama:** Webhook imzası geçerli olsa dahi, gelen siparişin tutarı (`amount_kurus`), para birimi (`TRY`) ve durumu Shopier REST API (`GET /v1/orders/...`) üzerinden tekrar sorgulanır; `pending` siparişle tutar uyuşmazsa hak tanımlanmaz ve güvenlik alarmı (`audit_logs`) üretilir.
2. **Idempotency (Mükerrer İşlem Engeli):** Shopier aynı webhook'u birden fazla kez gönderebilir. `payments` tablosunda `UNIQUE(provider_payment_id)` ve `UNIQUE(idempotency_key)` kısıtları vardır; tekrar gelen bildirim `200 OK` döner ancak ikinci kez 120 dakika veya proje oluşturmaz.
3. **Callback Tek Başına Kanıt Değildir:** Müşterinin tarayıcı dönüşünde (`callback`) imza geçerliyse bile API teyidi henüz gelmemişse ekranda `"Ödemeniz doğrulanıyor, birkaç saniye içinde aktif edilecektir"` gösterilir.
4. **Hata ve Manuel Kurtarma:** Webhook gecikirse 15 dakikalık Cron görevi `pending` siparişleri Shopier API'den sorgular; ek olarak yönetici panelinde `"Shopier'dan Yeniden Sorgula"` düğmesi yer alır.
5. **Canlı Ödeme Test Kuralı:** Geliştirme kuralları gereği gerçek mağaza anahtarlarıyla test siparişi doğrulanmadan Shopier entegrasyonu "canlıya hazır" ilan edilmez.
