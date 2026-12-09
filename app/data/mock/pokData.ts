/**
 * Merkezi hizmet kataloğu, konsept portföy ve yönetilebilir SSS verileri.
 * Not: Gerçek fiyatlar, Shopier ürün URL'leri ve kesinleşmemiş işletme kuralları
 * sabitlenmemiştir; yönetici panelinden düzenlenebilir yapı esas alınmıştır.
 */

export type PackageCategoryKey =
  | "web_design"
  | "setup"
  | "support_monthly"
  | "support_extra";

export interface MockServicePackage {
  slug: string;
  category: PackageCategoryKey;
  categoryLabel: string;
  name: string;
  summary: string;
  priceKurus: number | null;
  billingLabel: string;
  pageLimitLabel: string;
  revisionLimitLabel: string;
  features: string[];
  included: string[];
  excluded: string[];
  shopierProductUrl: string | null;
  highlighted?: boolean;
}

export const PACKAGE_CATEGORIES: Array<{ key: PackageCategoryKey; title: string; subtitle: string }> = [
  {
    key: "web_design",
    title: "Web Tasarım Paketleri",
    subtitle: "Kişiye ve kuruma özel, mobil uyumlu ve kendi hostinginizde çalışan web siteleri.",
  },
  {
    key: "setup",
    title: "Kurulum ve Yapılandırma Hizmetleri",
    subtitle: "Alan adı, hosting, DNS, SSL ve kurumsal e-posta kurulum desteği.",
  },
  {
    key: "support_monthly",
    title: "Aylık Teknik Destek",
    subtitle: "AnyDesk ile aylık 120 dakika randevulu uzaktan teknik destek paketi.",
  },
  {
    key: "support_extra",
    title: "Ek Destek Hizmetleri",
    subtitle: "Aylık 120 dakika hakkı tükendiğinde veya ek ihtiyaçlarda alınabilen ek süre paketleri.",
  },
];

export const MOCK_PACKAGES: MockServicePackage[] = [
  {
    slug: "web-tasarim-baslangic",
    category: "web_design",
    categoryLabel: "Web Tasarım Paketleri",
    name: "Kişisel & Tanıtım Web Sitesi",
    summary: "Bireysel markalar, serbest çalışanlar ve portföy ihtiyaçları için modern, mobil uyumlu site.",
    priceKurus: null,
    billingLabel: "Tek Seferlik · Fiyat Yönetici Panelinden Belirlenecek",
    pageLimitLabel: "Yönetici ayarlı sayfa kapsamı",
    revisionLimitLabel: "Yönetici ayarlı revizyon hakkı",
    shopierProductUrl: null,
    features: [
      "HTML, CSS, JavaScript veya ihtiyaca göre PHP geliştirme",
      "Mobil uyumlu (responsive) tasarım",
      "Temel SEO ve iletişim formu kurulumu",
      "Müşterinin kendi hosting hesabına yükleme ve SSL kontrolü",
    ],
    included: [
      "Kişiye özel arayüz tasarımı ve mobil uyumluluk",
      "HTML, CSS, JavaScript (veya uyumlu PHP) kodlama",
      "Temel SEO başlık/meta ve iletişim formu kurulumu",
      "Mevcut hosting hesabına yükleme ve SSL kontrolü",
    ],
    excluded: [
      "Alan adı ve hosting satın alma bedeli (müşteriye aittir)",
      "Kurumsal e-posta istemci kurulumları (ayrı kurulum paketi)",
      "Büyük ölçekli özel e-ticaret / pazaryeri yazılımları",
    ],
  },
  {
    slug: "web-tasarim-kurumsal",
    category: "web_design",
    categoryLabel: "Web Tasarım Paketleri",
    name: "Kurumsal Web Sitesi Paketi",
    summary: "Şirketler ve hizmet işletmeleri için hızlı, SEO odaklı, güven veren kurumsal web sitesi.",
    priceKurus: null,
    billingLabel: "Tek Seferlik · Fiyat Yönetici Panelinden Belirlenecek",
    pageLimitLabel: "Yönetici ayarlı sayfa kapsamı",
    revisionLimitLabel: "Yönetici ayarlı revizyon hakkı",
    shopierProductUrl: null,
    highlighted: true,
    features: [
      "Kişiye/kuruma özel tasarım ve sayfa hiyerarşisi",
      "Hizmetler, hakkımızda, portföy, SSS ve iletişim sayfaları",
      "Alan adı–hosting bağlantısı, SSL ve yayına alma",
      "Revizyon ve teslimat süreci takibi",
    ],
    included: [
      "Kuruma özel çok sayfalı web tasarımı ve menü mimarisi",
      "HTML, CSS, JS ve ihtiyaca göre ek yazılım geliştirme",
      "Temel SEO yapılandırması, sitemap/robots uyumu",
      "Müşteri hostingine yayına alma ve revizyon süreci",
    ],
    excluded: [
      "Alan adı, hosting ve kurumsal e-posta abonelik ücretleri",
      "Üçüncü parti ücretli eklenti/tema/lisans maliyetleri",
      "Sürekli aylık teknik bakım (aylık destek paketi gerektirir)",
    ],
  },
  {
    slug: "kurulum-yapilandirma",
    category: "setup",
    categoryLabel: "Kurulum ve Yapılandırma Hizmetleri",
    name: "Kurulum ve Yapılandırma Desteği",
    summary: "Alan adı, hosting, DNS, SSL ve kurumsal e-posta istemci kurulumları için teknik destek.",
    priceKurus: null,
    billingLabel: "Tek Seferlik · Fiyat Yönetici Panelinden Belirlenecek",
    pageLimitLabel: "Tek kurulum kapsamı",
    revisionLimitLabel: "Doğrulama testi dahil",
    shopierProductUrl: null,
    features: [
      "Alan adı ve hosting satın alma rehberliği (mülkiyet müşteride kalır)",
      "DNS, nameserver ve SSL yapılandırması",
      "IMAP, POP3 ve SMTP kurumsal e-posta ayarları",
      "Outlook, Thunderbird, Android, iPhone, Windows, macOS ve Linux kurulumu",
    ],
    included: [
      "Alan adı ve hosting satın alma sürecinde yönlendirme",
      "DNS ve nameserver yönlendirme, alan adı–hosting eşleştirme",
      "SSL sertifikası kurulum ve HTTPS doğrulaması",
      "IMAP/POP3/SMTP ve Outlook, Thunderbird, mobil/masaüstü kurulumu",
    ],
    excluded: [
      "Alan adı, hosting ve e-posta sağlayıcı faturaları (müşteri öder)",
      "Sağlayıcı kaynaklı sunucu donanım arızaları",
      "Müşteri adına şifrelerin açık metin olarak arşivlenmesi",
    ],
  },
  {
    slug: "aylik-uzaktan-destek-120",
    category: "support_monthly",
    categoryLabel: "Aylık Teknik Destek",
    name: "Aylık Uzaktan Teknik Destek (120 Dakika)",
    summary: "Aylık 120 dakika (2 saat) AnyDesk ve teknik çözüm hakkı; randevulu çalışma.",
    priceKurus: null,
    billingLabel: "Aylık Dönemlik · Fiyat Yönetici Panelinden Belirlenecek",
    pageLimitLabel: "120 dakika / ay",
    revisionLimitLabel: "Sınırsız değildir · Ek 30/60 dk alınabilir",
    shopierProductUrl: null,
    highlighted: true,
    features: [
      "Windows, macOS ve Linux uzaktan teknik destek",
      "AnyDesk ile müşteri onaylı güvenli bağlantı",
      "E-posta, internet, DNS, hosting ve web sitesi sorun giderme",
      "Aktif işlem süresine göre adil dakika sayacı",
    ],
    included: [
      "Aylık toplam 120 dakika aktif uzaktan teknik destek",
      "Windows, macOS ve Linux sistemlerde AnyDesk bağlantısı",
      "Müşteri paneli ve WhatsApp Business üzerinden talep açma",
      "Yazılım, bağlantı, e-posta ve küçük web düzenleme desteği",
    ],
    excluded: [
      "Donanım tamiri ve fiziksel parça değişimi",
      "Profesyonel veri kurtarma işlemleri",
      "Büyük ölçekli sunucu / veri merkezi yönetimi ve sınırsız destek",
    ],
  },
  {
    slug: "ek-destek-30",
    category: "support_extra",
    categoryLabel: "Ek Destek Hizmetleri",
    name: "Ek Uzaktan Destek (30 Dakika)",
    summary: "Aylık 120 dakika hakkı dolduğunda veya tekil acil teknik işlemler için ek süre.",
    priceKurus: null,
    billingLabel: "Tek Seferlik · Fiyat Yönetici Panelinden Belirlenecek",
    pageLimitLabel: "30 dakika ek hak",
    revisionLimitLabel: "Ödeme doğrulama sonrası tanımlanır",
    shopierProductUrl: null,
    features: [
      "Mevcut müşteri hesabına +30 dakika ekler",
      "AnyDesk ile randevulu uzaktan destek",
      "Ödeme doğrulandıktan sonra aktifleşir",
    ],
    included: [
      "30 dakika aktif uzaktan teknik çözüm süresi",
      "Windows, macOS, Linux, e-posta veya web sitesi desteği",
    ],
    excluded: [
      "Donanım tamiri, parça değişimi ve veri kurtarma",
      "Ödeme doğrulanmadan süre tanımlaması",
    ],
  },
  {
    slug: "ek-destek-60",
    category: "support_extra",
    categoryLabel: "Ek Destek Hizmetleri",
    name: "Ek Uzaktan Destek (60 Dakika)",
    summary: "Daha kapsamlı kurulum, sorun giderme veya yoğun dönemler için 1 saatlik ek hak.",
    priceKurus: null,
    billingLabel: "Tek Seferlik · Fiyat Yönetici Panelinden Belirlenecek",
    pageLimitLabel: "60 dakika ek hak",
    revisionLimitLabel: "Ödeme doğrulama sonrası tanımlanır",
    shopierProductUrl: null,
    features: [
      "Mevcut müşteri hesabına +60 dakika ekler",
      "30 veya 60 dakikalık randevu slotlarıyla kullanılabilir",
      "Ödeme doğrulandıktan sonra aktifleşir",
    ],
    included: [
      "60 dakika aktif uzaktan teknik çözüm süresi",
      "Çoklu cihaz e-posta kurulumu veya detaylı teknik inceleme",
    ],
    excluded: [
      "Donanım tamiri, fiziksel parça değişimi ve veri kurtarma",
      "Büyük ölçekli sunucu yönetimi",
    ],
  },
];

export type PortfolioCategory = "Kurumsal" | "Kişisel" | "Portföy" | "Blog" | "Diğer";

export interface MockPortfolioItem {
  id: string;
  title: string;
  category: PortfolioCategory;
  stack: string;
  description: string;
  isConcept: true;
  badgeText: string;
  altText: string;
}

export const PORTFOLIO_CATEGORIES: Array<"Tümü" | PortfolioCategory> = [
  "Tümü",
  "Kurumsal",
  "Kişisel",
  "Portföy",
  "Blog",
  "Diğer",
];

export const MOCK_PORTFOLIO: MockPortfolioItem[] = [
  {
    id: "concept-kurumsal-1",
    title: "Kurumsal Danışmanlık & Mühendislik Konsepti",
    category: "Kurumsal",
    stack: "HTML / CSS / JS · Mobil Uyumlu · Temel SEO",
    description:
      "Hizmet kapsamı, kurumsal tanıtım, SSS ve hızlı teklif/iletişim akışına sahip çok sayfalı kurumsal konsept tasarım.",
    isConcept: true,
    badgeText: "Konsept Tasarım (Demo)",
    altText: "Kurumsal danışmanlık web sitesi siyah ve sarı konsept önizlemesi",
  },
  {
    id: "concept-kisisel-1",
    title: "Kişisel Uzman & Eğitmen Tanıtım Konsepti",
    category: "Kişisel",
    stack: "Özel Arayüz · İletişim Formu · SSL",
    description:
      "Bireysel uzmanlar, eğitmenler ve serbest danışmanlar için özgeçmiş, çalışma alanları ve iletişim odaklı konsept site.",
    isConcept: true,
    badgeText: "Konsept Tasarım (Demo)",
    altText: "Kişisel tanıtım web sitesi konsept önizlemesi",
  },
  {
    id: "concept-portfoy-1",
    title: "Mimarlık & Tasarım Stüdyosu Portföy Konsepti",
    category: "Portföy",
    stack: "Görsel Galeri · Kategori Filtresi · Hızlı Yükleme",
    description:
      "Projeleri kategorilere göre sergileyen, sade tipografi ve yüksek kontrastlı galeri düzenine sahip konsept portföy.",
    isConcept: true,
    badgeText: "Konsept Tasarım (Demo)",
    altText: "Mimarlık ve tasarım stüdyosu portföy konsept önizlemesi",
  },
  {
    id: "concept-blog-1",
    title: "Teknik Yayın & Bilgi Merkezi Blog Konsepti",
    category: "Blog",
    stack: "PHP / Statik İçerik · SEO Yapısal Veri",
    description:
      "Okunabilirliği yüksek makale düzeni, kategori dizini ve arama motoru uyumlu başlık hiyerarşisi sunan konsept blog.",
    isConcept: true,
    badgeText: "Konsept Tasarım (Demo)",
    altText: "Teknik yayın ve bilgi merkezi blog sitesi konsept önizlemesi",
  },
  {
    id: "concept-diger-1",
    title: "Tek Sayfa Hizmet & Kampanya Açılış Konsepti",
    category: "Diğer",
    stack: "Landing Page · Form Doğrulama · Kurumsal E-posta",
    description:
      "Belirli bir hizmet veya etkinlik için dönüşüm odaklı açılış sayfası ve kurumsal e-posta kurulumu konsept çalışması.",
    isConcept: true,
    badgeText: "Konsept Tasarım (Demo)",
    altText: "Tek sayfa açılış sayfası konsept tasarım önizlemesi",
  },
];

export interface MockFaqItem {
  id: string;
  category: string;
  q: string;
  a: string;
}

export const MOCK_FAQS: MockFaqItem[] = [
  {
    id: "faq-1",
    category: "Web Tasarımı",
    q: "Web sitesi tasarım süreci nasıl ilerler?",
    a: "Hizmetinizi seçip Shopier üzerinden satın aldıktan sonra müşteri panelinizden 15 alanlı tasarım brief formunu doldurursunuz. Tasarım hazırlanır, önizleme paylaşılır, revizyon haklarınız kapsamında düzenlemeler yapılır ve onayınızla mevcut hostinginizde yayına alınır.",
  },
  {
    id: "faq-2",
    category: "Altyapı & Mülkiyet",
    q: "Alan adım ve hostingim yoksa ne yapmalıyım?",
    a: "Alan adı ve hosting satın alma sürecinde size adım adım rehberlik ediyoruz. Dilerseniz ek kurulum ve yapılandırma desteğiyle kendi adınıza uygun sağlayıcıdan hesap açmanıza ve yapılandırmanıza yardımcı oluruz.",
  },
  {
    id: "faq-3",
    category: "Altyapı & Mülkiyet",
    q: "Hosting hizmetini POK mu sağlıyor?",
    a: "Hayır. POK bir hosting şirketi veya alan adı satıcısı değildir. Hosting, alan adı ve kurumsal e-posta hizmetlerini doğrudan kendi seçtiğiniz sağlayıcıdan kendi adınıza satın alır ve bedelini sağlayıcıya ödersiniz.",
  },
  {
    id: "faq-4",
    category: "Altyapı & Mülkiyet",
    q: "Alan adı kimin adına kayıt edilir?",
    a: "Alan adı her zaman doğrudan müşterinin kendi adına ve kendi sağlayıcı hesabına kayıt edilir. Tüm kontrol ve mülkiyet sizde kalır.",
  },
  {
    id: "faq-5",
    category: "Kurulum & E-posta",
    q: "E-posta kurulumunu yapıyor musunuz?",
    a: "Evet. Kurulum ve yapılandırma desteği kapsamında kurumsal e-posta hesaplarınızın oluşturulması ve Outlook, Thunderbird, Android, iPhone, Windows, macOS ile Linux cihazlarınıza kurulumu yapılır.",
  },
  {
    id: "faq-6",
    category: "Kurulum & E-posta",
    q: "IMAP ve POP3 desteği var mı?",
    a: "Evet. E-posta sağlayıcınızın sunduğu ayarlara göre IMAP, POP3 ve SMTP yapılandırmaları güvenli portlar üzerinden gerçekleştirilir.",
  },
  {
    id: "faq-7",
    category: "Teknik Destek",
    q: "Windows ve macOS desteği var mı?",
    a: "Evet. Aylık uzaktan teknik destek ve e-posta/program yapılandırma hizmetlerimiz hem Windows hem de macOS işletim sistemlerini kapsar.",
  },
  {
    id: "faq-8",
    category: "Teknik Destek",
    q: "Linux desteği var mı?",
    a: "Evet. Masaüstü Linux dağıtımlarında temel sistem yapılandırması, program ve e-posta istemcisi kurulumları ile bağlantı sorunlarında uzaktan destek sağlanır.",
  },
  {
    id: "faq-9",
    category: "Teknik Destek",
    q: "AnyDesk ile nasıl destek alırım?",
    a: "Destek talebiniz ve randevunuz onaylandıktan sonra oturum öncesinde açık bağlantıya onay verirsiniz; AnyDesk bağlantı kodunuzu paylaşmanızla teknik işlem başlatılır. Müşteri onayı olmadan bağlantı kurulmaz.",
  },
  {
    id: "faq-10",
    category: "Teknik Destek",
    q: "Aylık destek süresi ne kadar?",
    a: "Ana uzaktan teknik destek paketi aylık 120 dakika (2 saat) aktif teknik çözüm süresi içerir. Sınırsız destek kapsamı sunulmamaktadır; yalnızca aktif teknik çalışma süresi sayaçtan düşülür.",
  },
  {
    id: "faq-11",
    category: "Randevu & İletişim",
    q: "Destek randevusu nasıl alınır?",
    a: "Müşteri panelindeki Randevularım bölümünden Türkiye saatine (Europe/Istanbul) göre tanımlı müsait gün ve saat aralıklarından kalan sürenize uygun 30 veya 60 dakikalık slot seçebilirsiniz.",
  },
  {
    id: "faq-12",
    category: "Randevu & İletişim",
    q: "WhatsApp üzerinden destek alabilir miyim?",
    a: "Evet. Müşteri panelinin yanı sıra WhatsApp Business üzerinden de destek talebi iletebilirsiniz. WhatsApp üzerinden gerçekleştirilen aktif teknik çözüm süreleri de aylık destek hakkınızdan düşülür ve kayıt altına alınır.",
  },
  {
    id: "faq-13",
    category: "Politika & Ek Süre",
    q: "Kullanılmayan destek dakikaları devreder mi?",
    a: "Kullanılmayan aylık dakikaların sonraki aya devri işletme politikası olarak yönetici panelinden belirlenir ve güncel paket koşullarında duyurulur; şu aşamada kesinleşmiş otomatik devir taahhüdü yoktur.",
  },
  {
    id: "faq-14",
    category: "Politika & Ek Süre",
    q: "Ek destek nasıl satın alınır?",
    a: "Aylık 120 dakika hakkınız dolduğunda Paketler veya Müşteri Paneli > Ek Hizmet Satın Al bölümünden Ek 30 dakika ya da Ek 60 dakika paketlerini Shopier üzerinden satın alabilirsiniz. Ödeme doğrulandıktan sonra süreniz hesabınıza eklenir.",
  },
  {
    id: "faq-15",
    category: "Web Tasarımı",
    q: "Web sitesi teslim süreci nasıl işler?",
    a: "Onayladığınız tasarım, kendi hosting hesabınıza yüklenir; alan adı, DNS ve SSL kontrolleri tamamlanır. Teslimat ve tüm aşama geçmişi müşteri panelinizde kayıtlı kalır.",
  },
];

export const MOCK_CUSTOMER_PROFILE = {
  customerCode: "M-100001",
  fullName: "Demo Müşteri (Örnek)",
  email: "demo@pok.com.tr",
  phone: "+90 500 000 00 00",
  packageName: "Aylık Uzaktan Teknik Destek (120 Dk)",
  totalMinutes: 120,
  usedMinutes: 45,
  remainingMinutes: 75,
  nextAppointmentUtc: "2026-12-10T18:00:00Z",
  lastPaymentSummary: "Örnek Kayıt · Shopier Doğrulama Bekleniyor (Demo)",
};

export const MOCK_CUSTOMER_ORDERS = [
  {
    orderCode: "ORD-2026-000001",
    productName: "Kurumsal Web Sitesi Paketi (Demo)",
    amountKurus: null,
    paymentStatus: "Beklemede (Demo)",
    fulfillmentStatus: "Brief Bekleniyor",
    createdAtUtc: "2026-12-08T10:30:00Z",
  },
  {
    orderCode: "ORD-2026-000002",
    productName: "Aylık Uzaktan Teknik Destek 120 Dk (Demo)",
    amountKurus: null,
    paymentStatus: "Örnek Doğrulandı",
    fulfillmentStatus: "Aktif (75/120 dk)",
    createdAtUtc: "2026-12-01T09:00:00Z",
  },
];

export const MOCK_CUSTOMER_PROJECTS = [
  {
    projectCode: "PRJ-2026-001",
    title: "Örnek Kurumsal Web Sitesi Projesi",
    status: "Brief Bekleniyor",
    revisionQuota: "Yönetici ayarlı",
    updatedAtUtc: "2026-12-08T11:00:00Z",
  },
];

export const MOCK_SUPPORT_TICKETS = [
  {
    ticketCode: "T-2026-000001",
    customerCode: "M-100001",
    source: "Müşteri Paneli",
    category: "Kurumsal e-posta",
    subject: "Outlook IMAP/SMTP bağlantı ayarı (Demo)",
    status: "Randevu onaylandı",
    minutesUsed: 30,
    updatedAtUtc: "2026-12-07T18:45:00Z",
  },
  {
    ticketCode: "T-2026-000002",
    customerCode: "M-100001",
    source: "WhatsApp Business",
    category: "DNS",
    subject: "Nameserver yönlendirme kontrolü (Demo)",
    status: "Çözüldü",
    minutesUsed: 15,
    updatedAtUtc: "2026-12-05T14:20:00Z",
  },
];

export const MOCK_APPOINTMENTS = [
  {
    id: "APT-DEMO-1",
    customerCode: "M-100001",
    ticketCode: "T-2026-000001",
    startUtc: "2026-12-10T18:00:00Z",
    durationMin: 30,
    channel: "AnyDesk",
    status: "Onaylandı (Demo)",
  },
  {
    id: "APT-DEMO-2",
    customerCode: "M-100001",
    ticketCode: "T-2026-000002",
    startUtc: "2026-12-05T11:00:00Z",
    durationMin: 30,
    channel: "AnyDesk",
    status: "Tamamlandı (Demo)",
  },
];

export const MOCK_WORKING_HOURS = [
  { day: "Pazartesi", rule: "Tam gün (Saat yönetici tarafından kesinleştirilecek)" },
  { day: "Salı", rule: "Tam gün (Saat yönetici tarafından kesinleştirilecek)" },
  { day: "Çarşamba", rule: "21:00 – 22:00 (TSİ)" },
  { day: "Perşembe", rule: "21:00 – 22:00 (TSİ)" },
  { day: "Cuma", rule: "21:00 – 22:00 (TSİ)" },
  { day: "Cumartesi", rule: "Tam gün (Saat yönetici tarafından kesinleştirilecek)" },
  { day: "Pazar", rule: "Tam gün (Saat yönetici tarafından kesinleştirilecek)" },
];

export const MOCK_ADMIN_STATS = {
  totalCustomers: 12,
  pendingOrders: 3,
  activeProjects: 4,
  openTickets: 5,
  whatsappWaiting: 2,
  todayAppointments: 2,
};

export const MOCK_AUDIT_LOGS = [
  {
    id: "LOG-DEMO-1",
    actor: "admin@pok.com.tr (Demo)",
    action: "SUPPORT_MINUTES_ADJUSTED",
    target: "M-100001",
    summary: "Örnek denetim kaydı — WhatsApp desteği +15 dk düşüm",
    createdAtUtc: "2026-12-07T19:00:00Z",
  },
  {
    id: "LOG-DEMO-2",
    actor: "system (Demo)",
    action: "APPOINTMENT_SLOT_LOCKED",
    target: "APT-DEMO-1",
    summary: "Örnek randevu slot kilidi doğrulaması",
    createdAtUtc: "2026-12-07T18:10:00Z",
  },
];

export const LEGAL_DRAFT_DOCS: Record<string, { title: string; summary: string; sections: string[] }> = {
  "kvkk-aydinlatma": {
    title: "KVKK Aydınlatma Metni (Taslak)",
    summary: "6698 sayılı KVKK ve 18 Şubat 2026 tarihli 2026/347 sayılı İlke Kararı uyarınca hukuki onay öncesi taslak yapı.",
    sections: [
      "Veri Sorumlusu bilgileri şirket/şahıs kuruluş kaydı tamamlandığında yönetici panelinden doldurulacaktır.",
      "İşlenen kişisel veriler (kimlik, iletişim, sipariş, destek talebi, randevu ve teknik kayıtlar) ile yurt dışı aktarım bilgisi (Cloudflare, WhatsApp, AnyDesk) fiili işleyişe uygun biçimde hukuk danışmanı tarafından onaylanacaktır.",
      "Açık rıza metinleri bu aydınlatma metninden ayrı onay kutuları ile sunulur.",
    ],
  },
  "gizlilik-politikasi": {
    title: "Gizlilik Politikası (Taslak)",
    summary: "Hukuki inceleme öncesi yönetici panelinden düzenlenebilir taslak metin alanı.",
    sections: [
      "Müşterilerin alan adı, hosting ve e-posta parolaları POK veritabanında açık metin olarak saklanmaz.",
      "Belgeler ve destek ekran görüntüleri yalnızca yetkili müşteri ve ilgili destek süreci kapsamında erişilebilir.",
    ],
  },
  "cerez-politikasi": {
    title: "Çerez Politikası (Taslak)",
    summary: "Zorunlu oturum/güvenlik çerezleri ve Turnstile doğrulama çerezleri için taslak bilgilendirme.",
    sections: [
      "Oturum güvenliği (HttpOnly, Secure, SameSite) dışında pazarlama çerezi kullanılmaması hedeflenmektedir.",
    ],
  },
  "hizmet-sartlari": {
    title: "Hizmet Şartları (Taslak)",
    summary: "Web tasarım, kurulum ve aylık 120 dk uzaktan teknik destek sınırlarını tanımlayan taslak metin.",
    sections: [
      "POK alan adı veya hosting satışı yapmaz; altyapı hesapları müşterinin kendi mülkiyetinde kalır.",
      "Donanım tamiri, fiziksel parça değişimi ve profesyonel veri kurtarma kapsam dışıdır.",
    ],
  },
  "mesafeli-hizmet-sozlesmesi": {
    title: "Mesafeli Hizmet Sözleşmesi (Taslak)",
    summary: "6502 sayılı Kanun ve Mesafeli Sözleşmeler Yönetmeliği uyarınca avukat onayı bekleyen taslak.",
    sections: [
      "Satıcı ticari unvanı, MERSİS/Vergi No, KEP adresi ve cayma hakkı istisnaları onay sonrası yayımlanacaktır.",
    ],
  },
  "on-bilgilendirme-formu": {
    title: "Ön Bilgilendirme Formu (Taslak)",
    summary: "Shopier ödemesi öncesinde müşteriye sunulacak taslak ön bilgilendirme alanı.",
    sections: [
      "Hizmet bedeli, teslim süresi ve iade koşulları satın alma aşamasında açıkça gösterilir.",
    ],
  },
  "iptal-ve-iade": {
    title: "İptal ve İade Koşulları (Taslak)",
    summary: "14 günlük cayma hakkı ve kişiye özel tasarım/ifasına başlanan hizmet istisnaları için taslak.",
    sections: [
      "Hukuk danışmanı onayı olmadan bağlayıcı nihai hüküm olarak yayımlanmaz.",
    ],
  },
  "teknik-destek-kosullari": {
    title: "Teknik Destek Koşulları (Taslak)",
    summary: "Aylık 120 dakika hak, AnyDesk izni ve çalışma saatleri kuralları için taslak.",
    sections: [
      "Uzaktan bağlantı yalnızca müşterinin açık onayıyla AnyDesk üzerinden kurulur.",
    ],
  },
};
