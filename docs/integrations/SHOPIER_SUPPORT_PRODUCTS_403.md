# Shopier Destek Başvuru Metni — `GET /v1/products` HTTP 403 Erişim Kısıtı

> **Güvenlik Notu:** Bu belgede hiçbir API anahtarı, Personal Access Token (PAT), webhook sırrı veya kişisel hesap bilgisi yer almamaktadır. Destek talebi açarken de PAT değerini **kesinlikle paylaşmayınız**.

---

## Gönderime Hazır Destek Talebi Metni

**Konu:** Shopier REST API v1 — Personal Access Token (PAT) ile `GET /v1/products` İsteğinde HTTP 403 Yanıtı

Merhaba Shopier Destek Ekibi,

Kendi mağazamızın entegrasyonu için Shopier REST API v1 üzerinde Personal Access Token (PAT) ile salt-okunur bağlantı doğrulaması yapmaktayız.

Aynı PAT ile diğer temel uç noktalar başarılı yanıt (`HTTP 200`) verirken yalnızca ürün listeleme ucu `HTTP 403` hatası döndürmektedir:

- `GET https://api.shopier.com/v1/orders?limit=1` → `200 OK`
- `GET https://api.shopier.com/v1/webhooks` → `200 OK`
- `GET https://api.shopier.com/v1/shop/owner` → `200 OK`
- `GET https://api.shopier.com/v1/products?limit=1` → `403 Forbidden` (`error: "forbidden"`)

### Kontrol Edilmesini Talep Ettiğimiz Noktalar
1. Mağaza hesabımız için Ürün API (`GET /v1/products` / `products` okuma) erişiminin hesap veya mağaza seviyesinde etkin olup olmadığı,
2. Personal Access Token (PAT) yetki kapsamı içinde ürün okuma izni için ek bir mağaza onayı veya geliştirici/API izni gerekip gerekmediği,
3. Gerekli mağaza izni varsa hesabımız için `GET /v1/products` erişiminin tanımlanması.

Bilgilerinize sunar, desteğiniz için teşekkür ederiz.
