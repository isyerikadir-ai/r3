# 12 — Hukuki Uyum, KVKK ve Türkiye Mevzuatı Araştırma Notları

> **ÖNEMLİ UYARI:** Bu doküman bir hukuk müşavirliği veya mali müşavirlik mütalaası değildir. Resmî mevzuat kaynakları temel alınarak teknik/idari gereksinimler çıkarılmıştır; nihai hukuki metinler ve vergisel sınıflandırma **avukat ve mali müşavir onayı** olmadan kesin hüküm olarak yayımlanmamalıdır. Yazılımda tüm yasal metinler yönetici panelinden düzenlenebilir **taslak alanları** olarak hazırlanacaktır.

---

## 1. KVKK (6698 Sayılı Kanun) ve 18 Şubat 2026 Tarihli 2026/347 Sayılı İlke Kararı

24 Mart 2026 tarihli ve 33203 sayılı Resmî Gazete'de yayımlanan **18 Şubat 2026 tarihli 2026/347 sayılı KVKK İlke Kararı**, aydınlatma ve açık rıza süreçleri için POK'un arayüz tasarımını doğrudan bağlayan şu kuralları getirmiştir:

1. **Aydınlatma ve Açık Rızanın Kesin Ayrımı:**
   - "Bilgilendirme ve Onay Formu" gibi tek başlık veya *"Aydınlatma metnini okudum, kişisel verilerimin işlenmesini kabul ediyorum"* şeklinde **tek onay kutusu hukuka aykırıdır**.
   - POK kayıt/iletişim/ödeme ekranlarında Aydınlatma Metni okuma/bilgilendirme katmanı olarak sunulacak; açık rıza gerektiren işlemler (ör. yurt dışı aktarım veya ticari ileti) için **ayrı, önceden işaretsiz onay kutuları** kullanılacaktır.
2. **Yurt Dışına Veri Aktarımı Gerçekliği:**
   - Fiili durumla metinler birebir örtüşmelidir. POK altyapısında kullanılan **Cloudflare** (Edge/D1/R2/Email — küresel/AB-ABD sunucuları), **Shopier** (Türkiye içi ödeme kuruluşu / iş ortağı aktarımı), **WhatsApp** (Meta — yurt dışı sunucular) ve **AnyDesk** (uzaktan destek oturumu — yurt dışı altyapı) açıkça envantere işlenmelidir.
   - KVKK Md. 9 kapsamında yurt dışına aktarım için yeterlilik kararı, **Standart Sözleşme** (Kurum'a 5 iş günü içinde bildirim) veya istisnai/arızi hâller hukuk danışmanıyla netleştirilmelidir.
3. **Veri Sorumlusu / Veri İşleyen Rolleri:**
   - POK kendi müşterilerinin kimlik, iletişim, sipariş ve talep verilerinde **Veri Sorumlusu**dur.
   - Cloudflare, e-posta sağlayıcısı gibi altyapı hizmetleri sözleşmesel olarak **Veri İşleyen** konumundadır (DPA incelenmelidir).

---

## 2. Vergisel Sınıflandırma, GVK Mükerrer 20/B ve NACE Rev. 2.1

- **GVK Mükerrer Madde 20/B Değerlendirmesi (Teyit Gerektirir):**
  - Kanun maddesi sosyal içerik üreticiliği, internet üzerinden sunulan belirli bireysel hizmetler (kurs, eğitim, veri işleme ve geliştirme, ürün tanıtımı) ve mobil uygulama geliştiriciliğini kapsar (%15 banka stopajı ve hasılat sınırı şartıyla).
  - Ancak Gelir İdaresi Başkanlığı (GİB) özelgeleri ve vergi uygulaması incelemesinde; **müşteriye özel web sitesi tasarımı, yazılım kodlama, kurulum ve sürekli teknik destek/bakım** hizmetlerinin klasik ticari/serbest meslek faaliyeti olarak değerlendirilip GVK Mükerrer 20/B kapsamı **dışında kalması** ciddi bir olasılıktır.
  - **Yapılacak İşlem:** POK'un fiili hizmet kapsamı (web tasarım + kurulum + aylık 120 dk uzaktan destek + ek paketler) eksiksiz şekilde mali müşavirle paylaşılmalı ve tereddüt varsa **GİB'den yazılı özelge** talep edilmelidir. Şahıs işletmesi veya sermaye şirketi kuruluşu ile **e-Arşiv Fatura / e-Fatura / e-SMM** düzeni buna göre kurulacaktır.
- **Esnaf ve Tacir Ayrımı / NACE Rev. 2.1:**
  - TÜİK ve AB uyumlu **NACE Rev. 2.1** sınıflamasında bilgisayar programlama, web tasarımı ve bilişim danışmanlığı/destek altılı faaliyet kodları vergi levhası ve oda/sicil kaydında mali müşavir ile doğrulanmalıdır.

---

## 3. E-Ticaret ve Tüketici Mevzuatı (`ticaret.gov.tr`, `eticaret.gov.tr`, `resmigazete.gov.tr`)

| Başlık | Mevzuat Gereksinimi | POK Tasarım Karşılığı |
| :--- | :--- | :--- |
| **ETBİS Kaydı** | Kendi web sitesinden mesafeli hizmet sözleşmesiyle satış yapan işletmeler faaliyete başlarken ETBİS'e kayıt olup site altbilgisinde (footer) dinamik **ETBİS Karekodu** göstermelidir | Footer'da ETBİS karekod / doğrulama rozeti için yönetici ayar alanı hazırlanacaktır |
| **KEP (Kayıtlı Elektronik Posta)** | Sermaye şirketleri için zorunlu; resmî tebligat ve hukuki ihtilaf bildirimleri için kritik | Şirket türü netleşince KEP adresi yasal bilgi sayfalarına ve künyeye eklenecektir |
| **Ön Bilgilendirme & Mesafeli Hizmet Sözleşmesi** | 6502 sayılı Kanun ve Mesafeli Sözleşmeler Yönetmeliği gereği ödeme öncesi gösterim ve onay zorunlu | Ödeme öncesinde kalıcı veri saklayıcısı (e-posta + panel kaydı) ile gönderim ve `consent_records` kaydı |
| **14 Günlük Cayma Hakkı ve İstisnaları** | Hizmet sözleşmelerinde kural olarak 14 gün cayma hakkı vardır. Yönetmelik Md. 15 kapsamında *"tüketicinin onayı ile ifasına başlanan hizmetler"* veya *"kişiye özel hazırlanan hizmetler"* için istisna uygulanabilmesi adına **önceden açık bilgilendirme ve onay** gerekir | Hizmetin (ör. tasarım veya acil destek) cayma süresi dolmadan başlatılması isteniyorsa ayrı açık onay mekanizması eklenecektir |
| **Abonelik / Süreli Destek** | Aylık yenileme ve iptal şartları açık olmalı; gizli otomatik yenileme yapılmamalıdır | Shopier otomatik çekim yapmadığından her ay müşteri onayıyla yenileme linki gönderilir (tüketici lehine şeffaf model) |

---

## 4. İşletme Tarafında Hukuk/Mali Müşavir Onayı Bekleyen Maddeler Listesi

1. Gerçek şirket unvanı, MERSİS / Vergi No, KEP adresi ve açık iletişim adresi.
2. Vergi mükellefiyeti türü (Şahıs / Limited) ve GVK 20/B özelge / e-Arşiv fatura entegrasyon kararı.
3. 8 adet yasal metnin nihai hukuki onayı (KVKK Aydınlatma, Açık Rıza, Gizlilik, Çerez, Hizmet Şartları, Mesafeli Hizmet Sözleşmesi, Ön Bilgilendirme, İptal/İade, Teknik Destek Koşulları).
4. AnyDesk ticari lisans uygunluğu kontrolü.
5. ETBİS kayıt numarası ve karekod kodu.
