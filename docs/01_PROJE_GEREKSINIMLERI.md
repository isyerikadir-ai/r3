# 01 — Proje Gereksinimleri Şartnamesi (POK.COM.TR)

**Son Güncelleme:** 9 Aralık 2026
**Durum:** Aşama 0 — Onay Bekliyor
**Alan Adı:** `https://pok.com.tr`
**Marka:** POK
**Dil / Para Birimi / Saat Dilimi:** Türkçe / Türk Lirası (TL) / `Europe/Istanbul` (Veritabanı UTC)

---

## 1. İş Modeli ve Değişmez Sınırlar

POK.COM.TR, Türkiye'deki bireysel müşterilere ve işletmelere **web sitesi tasarımı, yazılım geliştirme, kurulum/yapılandırma ve uzaktan teknik destek** sunan bir bilişim platformudur.

### Değişmez İş Kuralları
1. **Hosting ve Alan Adı Satışı Yok:** POK, hosting şirketi veya alan adı bayisi değildir. Müşteriler alan adı, hosting ve kurumsal e-posta hizmetlerini doğrudan kendi adlarına ve kendi sağlayıcılarından satın alır.
2. **Mülkiyet Müşteride Kalır:** Tüm altyapı hesapları müşteri mülkiyetindedir; POK müşteri başına hosting maliyeti taşımaz.
3. **Sabit Fiyat Uydurulmaz:** Henüz netleşmemiş paket fiyatları, sayfa sayıları ve revizyon hakları kod içine sabitlenmez; tamamı yönetici panelinden düzenlenebilir yapıdadır.
4. **Kapsam Dışı Hizmetler:** Donanım tamiri, fiziksel parça değişimi, profesyonel veri kurtarma ve büyük ölçekli sunucu yönetimi kapsam dışıdır (ayrı hizmet veya kapsam dışı işlem olarak işaretlenir).
5. **Uzak Bağlantı Markası:** Müşteriye gösterilen tüm arayüzlerde uzak bağlantı yazılımı yalnızca **AnyDesk** adıyla yer alır; lisans/ürün kademesi adı müşteri arayüzünde gösterilmez.

---

## 2. Hizmet Grupları

### 2.1. Web Sitesi Tasarım Hizmeti
- Kişiye özel web sitesi tasarımı (HTML, CSS, JavaScript ve gerektiğinde PHP veya uyumlu teknolojiler).
- Mobil uyumlu (responsive) kurumsal site, kişisel tanıtım sitesi, portföy sitesi ve blog sitesi.
- Temel SEO yapılandırması, iletişim formları, menü/sayfa düzenlemeleri.
- Mevcut müşteri hostingine yükleme, alan adı–hosting bağlantısı, SSL yapılandırması ve yayına alma.
- Yapılandırılabilir paketler (fiyat, sayfa limiti, revizyon hakkı yönetici panelinden yönetilir).
- Satın alma sonrası 15 alanlı **Tasarım Brief Formu** ve 12 adımlı durum takibi.

### 2.2. Kurulum ve Yapılandırma Desteği
- Alan adı ve hosting satın alma rehberliği.
- DNS ve nameserver yapılandırması, alan adı–hosting eşleştirme, SSL kurulumu ve kontrolü.
- Kurumsal e-posta kurulumu (IMAP, POP3, SMTP).
- İstemci kurulumları: Outlook, Thunderbird, Android, iPhone, Windows, macOS, Linux.
- Müşteri şifrelerinin açık metin olarak veritabanında **saklanmaması** (geçici/sınırlı erişim veya müşteri ekranında işlem).

### 2.3. Aylık Uzaktan Teknik Destek (120 Dakika / Ay)
- Ana destek paketi: **Aylık 120 dakika (2 saat)**.
- Kapsam: Windows, macOS, Linux teknik destek; AnyDesk uzaktan bağlantı; program kurulum/yapılandırma; internet ve bağlantı sorunları; e-posta (IMAP/POP3/SMTP) ve cihaz kurulumları; alan adı/DNS/hosting yapılandırma yardımı; web sitesi sorun giderme ve küçük teknik düzenlemeler/temel bakım.
- Süre takibi: Aktif teknik işlem sırasında sayaç çalışır; müşteri beklenirken durdurulabilir; WhatsApp üzerinden yapılan aktif teknik çözüm süresi de düşülür; yönetici müdahaleleri zorunlu audit log ile kaydedilir.
- Ek destek paketleri (ör. Ek 30 dk, Ek 60 dk): Yönetici panelinden fiyat/miktarı düzenlenebilir ayrı ürünler olarak tanımlanır; ödeme doğrulanmadan tanımlanmaz.
- Devir politikası (kullanılmayan dakikaların sonraki aya devredilip devredilmeyeceği): Yönetici panelinden politika ayarı olarak kontrol edilir.

---

## 3. Kullanıcı Rolleri ve Yetki Sınırları

| Rol | Tanım | Temel Yetkiler | Kısıtlar |
| :--- | :--- | :--- | :--- |
| `customer` | Kayıtlı ve e-postası doğrulanmış müşteri | Kendi profili, siparişleri, projeleri, destek talepleri, randevuları, kalan dakikası ve özel R2 dosyaları | Başka müşterinin hiçbir kaydını göremez; yönetici uçlarına erişemez |
| `support` *(gelecek faz)* | Destek personeli (şema hazır) | Atanan destek talepleri, randevular, oturum süre kaydı | Sistem ayarları, fiyatlar ve finansal iadelere erişim yönetici politikasına bağlı |
| `admin` | Platform yöneticisi | Tüm müşteriler, siparişler, ödemeler, projeler, talepler, takvim, çalışma saatleri, paketler, dakikalar, loglar ve ayarlar | MFA zorunlu; dakika ve bakiye müdahaleleri loglanır |

---

## 4. Fonksiyonel Modüller Özeti

### 4.1. Üyelik ve Müşteri Numarası
- Kayıt alanları: Ad, Soyad, E-posta (zorunlu, benzersiz), Şifre, Şifre Tekrarı + Turnstile doğrulaması + ayrı KVKK aydınlatma/açık rıza mekanizması.
- Tek kullanımlık, süreli, güvenli hash'lenmiş token ile zorunlu e-posta doğrulaması.
- Doğrulama tamamlandığında benzersiz `M-100001` formatında **Müşteri Numarası** otomatik atanır.
- İç sistem kimlikleri tahmin edilemeyen UUID (`crypto.randomUUID()`), harici referanslar `M-xxxxxx`, `ORD-YYYY-xxxxxx`, `T-YYYY-xxxxxx` formatındadır; ancak yetkilendirmede **hiçbir zaman** tahmin edilebilir numara tek başına anahtar olarak kullanılmaz.

### 4.2. Herkese Açık Site ve Yasal Sayfalar
- **Herkese Açık (SEO İndekslenir):** Ana sayfa, Hakkımızda, Hizmetler, Web sitesi tasarımı, Web sitesi kurulum desteği, Teknik destek, Paketler, Portföy, SSS, İletişim.
- **Kimlik/Yasal (Politika Bazlı):** Giriş yap (`noindex`), Kayıt ol (`noindex`), KVKK Aydınlatma Metni, Gizlilik Politikası, Çerez Politikası, Hizmet Şartları, Mesafeli Hizmet Sözleşmesi, Ön Bilgilendirme Formu, İptal ve İade Koşulları, Teknik Destek Koşulları.
- Yasal metin içerikleri hukuk danışmanı onayı alınana kadar yönetici panelinden düzenlenebilir **taslak şablon alanları** olarak tutulur.

### 4.3. Müşteri Paneli (14 Menü)
1. Genel Bakış (`Müşteri numarası, aktif hizmetler, bekleyen siparişler, devam eden projeler, açık talepler, yaklaşan randevular, aylık hak/kullanılan/kalan dk, son ödeme`)
2. Profilim
3. Siparişlerim
4. Web Sitesi Projelerim
5. Yeni Web Sitesi Talebi (Tasarım Briefi)
6. Destek Taleplerim
7. Yeni Destek Talebi
8. Randevularım
9. Destek Paketim
10. Kalan Destek Sürem
11. Ek Hizmet Satın Al
12. Ödeme Geçmişim
13. Belgelerim (R2 Özel Dosyalar)
14. Hesap ve Güvenlik Ayarları

### 4.4. Yönetici Paneli (21 Menü)
1. Genel Bakış
2. Müşteriler
3. Siparişler
4. Shopier Ödemeleri
5. Web Tasarım Projeleri
6. Tasarım Briefleri
7. Revizyonlar
8. Destek Talepleri
9. WhatsApp Talepleri
10. Randevu Takvimi
11. Çalışma Saatleri
12. Destek Paketleri
13. Kullanılan Destek Dakikaları
14. Ek Hizmetler
15. Abonelik Dönemleri
16. İptal ve İadeler
17. Dosya Yönetimi
18. Bildirim Kayıtları
19. Kullanıcı Yetkileri
20. Sistem Ayarları
21. Güvenlik ve İşlem Logları

---

## 5. Entegrasyon ve Altyapı Gereksinimleri

1. **Shopier:** Müşteri paket seçer -> giriş/kayıt sonrası sepet korunur -> sunucuda `ORD-...` bekleyen sipariş oluşur -> Shopier ödeme bağlantısına yönlendirilir -> sunucu tarafında imza doğrulama + `api_recheck` yapılır -> idempotent şekilde ödeme işlenir ve hak tanımlanır.
2. **E-posta:** Değiştirilebilir servis katmanı (`IEmailProvider`). Geliştirme/Free ortamında Cloudflare Email Sending (yalnızca doğrulanmış alıcılar); üretimde Cloudflare Workers Paid ($5/ay, 3.000 e-posta dahil) veya harici işlemsel e-posta sağlayıcısı.
3. **Dosya Depolama (R2):** Varsayılan özel (private) bucket, sahiplik kontrolü, magic-byte/MIME ve uzantı kontrolü, süreli erişim.
4. **Randevu Çift Rezervasyon Koruması:** Sabit 30 dakikalık slot mimarisi, benzersiz veritabanı kısıtı (`UNIQUE`), Cloudflare D1 `db.batch()` atomik rezervasyon + geçici kilit süresi (`expires_at`).
5. **WhatsApp:** Faz 1'de WhatsApp Business uygulaması üzerinden manuel talep kaydı + müşteri numarası eşleştirme; Faz 2'de Meta Cloud API / Coexistence incelemesi sonrası otomatik webhook entegrasyonu.
