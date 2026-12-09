/**
 * Aşama 1 yerel geliştirme ve arayüz doğrulaması için ÖRNEK / DEMO veriler.
 * Gerçek backend (Aşama 3-7) bağlandığında bu katman D1 / API kaynaklarıyla değişir.
 * Not: Henüz belirlenmemiş paket fiyatları ve sayfa/revizyon limitleri null bırakılmıştır.
 */

export interface MockServicePackage {
  slug: string;
  category: "web_design" | "setup" | "support_monthly" | "support_extra";
  name: string;
  summary: string;
  priceKurus: number | null;
  billingLabel: string;
  pageLimitLabel: string;
  revisionLimitLabel: string;
  features: string[];
  highlighted?: boolean;
}

export const MOCK_PACKAGES: MockServicePackage[] = [
  {
    slug: "web-tasarim-baslangic",
    category: "web_design",
    name: "Kişisel & Tanıtım Web Sitesi",
    summary: "Bireysel markalar, serbest çalışanlar ve portföy ihtiyaçları için modern, mobil uyumlu site.",
    priceKurus: null,
    billingLabel: "Tek Seferlik (Yönetici Panelinden Belirlenecek)",
    pageLimitLabel: "Yönetici ayarlı sayfa kapsamı",
    revisionLimitLabel: "Yönetici ayarlı revizyon hakkı",
    features: [
      "HTML, CSS, JavaScript veya ihtiyaca göre PHP geliştirme",
      "Mobil uyumlu (responsive) siyah-sarı veya markaya özel tasarım",
      "Temel SEO ve iletişim formu kurulumu",
      "Müşterinin kendi hosting hesabına yükleme ve SSL kontrolü",
    ],
  },
  {
    slug: "web-tasarim-kurumsal",
    category: "web_design",
    name: "Kurumsal Web Sitesi Paketi",
    summary: "Şirketler ve hizmet işletmeleri için hızlı, SEO odaklı, güven veren kurumsal web sitesi.",
    priceKurus: null,
    billingLabel: "Tek Seferlik (Yönetici Panelinden Belirlenecek)",
    pageLimitLabel: "Yönetici ayarlı sayfa kapsamı",
    revisionLimitLabel: "Yönetici ayarlı revizyon hakkı",
    highlighted: true,
    features: [
      "Kişiye/kuruma özel tasarım ve sayfa hiyerarşisi",
      "Hizmetler, hakkımızda, portföy, SSS ve iletişim sayfaları",
      "Alan adı–hosting bağlantısı, SSL ve yayına alma",
      "Revizyon ve teslimat süreci takibi",
    ],
  },
  {
    slug: "kurulum-yapilandirma",
    category: "setup",
    name: "Kurulum ve Yapılandırma Desteği",
    summary: "Alan adı, hosting, DNS, SSL ve kurumsal e-posta istemci kurulumları için teknik destek.",
    priceKurus: null,
    billingLabel: "Ek Hizmet (Yönetici Panelinden Belirlenecek)",
    pageLimitLabel: "Tek kurulum kapsamı",
    revisionLimitLabel: "Doğrulama testi dahil",
    features: [
      "Alan adı ve hosting satın alma rehberliği (mülkiyet müşteride kalır)",
      "DNS, nameserver ve SSL yapılandırması",
      "IMAP, POP3 ve SMTP kurumsal e-posta ayarları",
      "Outlook, Thunderbird, Android, iPhone, Windows, macOS ve Linux kurulumu",
    ],
  },
  {
    slug: "aylik-uzaktan-destek-120",
    category: "support_monthly",
    name: "Aylık Uzaktan Teknik Destek (120 Dakika)",
    summary: "Aylık 120 dakika (2 saat) AnyDesk ve teknik çözüm hakkı; randevulu çalışma.",
    priceKurus: null,
    billingLabel: "Aylık Dönemlik (Yönetici Panelinden Belirlenecek)",
    pageLimitLabel: "120 dakika / ay",
    revisionLimitLabel: "Ek 30 / 60 dk paket desteği",
    highlighted: true,
    features: [
      "Windows, macOS ve Linux uzaktan teknik destek",
      "AnyDesk ile müşteri onaylı güvenli bağlantı",
      "E-posta, internet, DNS, hosting ve web sitesi sorun giderme",
      "Aktif işlem süresine göre adil dakika sayacı",
    ],
  },
];

export const MOCK_PORTFOLIO = [
  {
    id: "demo-p-1",
    title: "Örnek Kurumsal Danışmanlık Sitesi",
    category: "Kurumsal Web Sitesi",
    stack: "HTML / CSS / JS · SEO · SSL",
    note: "Demo Portföy Kaydı — Aşama 2/4'te gerçek referanslarla değiştirilecektir.",
  },
  {
    id: "demo-p-2",
    title: "Örnek Mimarlık & Stüdyo Portföyü",
    category: "Portföy Sitesi",
    stack: "Mobil Uyumlu · Hızlı Yükleme",
    note: "Demo Portföy Kaydı — Gerçek müşteri sitesi değildir.",
  },
  {
    id: "demo-p-3",
    title: "Örnek Teknik Blog ve İletişim Portalı",
    category: "Blog & Kurulum",
    stack: "PHP / Özel Tema · Kurumsal E-posta",
    note: "Demo Portföy Kaydı — İnceleme amaçlı örnek çalışmadır.",
  },
];

export const MOCK_FAQS = [
  {
    q: "POK alan adı veya hosting satıyor mu?",
    a: "Hayır. POK bir hosting şirketi veya alan adı bayisi değildir. Alan adı, hosting ve kurumsal e-posta hesaplarını doğrudan kendi adınıza satın alırsınız; tam mülkiyet sizde kalır.",
  },
  {
    q: "Aylık uzaktan teknik destek paketi kaç dakika içerir?",
    a: "Ana uzaktan teknik destek paketi aylık 120 dakika (2 saat) içerir. Aktif teknik çözüm sırasında sayaç çalışır; ihtiyaç hâlinde ek 30 veya 60 dakikalık paketler tanımlanabilir.",
  },
  {
    q: "Uzaktan bağlantı hangi yazılımla yapılır?",
    a: "Uzaktan destek bağlantıları yalnızca AnyDesk üzerinden ve müşterinin açık izni alındıktan sonra gerçekleştirilir.",
  },
  {
    q: "Ödemeler nasıl alınır?",
    a: "Satın almalar Shopier güvencesiyle gerçekleştirilir; POK sisteminde kredi kartı bilgisi tutulmaz.",
  },
  {
    q: "Donanım tamiri veya fiziksel parça değişimi yapılıyor mu?",
    a: "Hayır. Donanım tamiri, fiziksel parça değişimi, profesyonel veri kurtarma ve büyük ölçekli sunucu yönetimi aylık uzaktan destek kapsamı dışındadır.",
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
  nextAppointmentUtc: "2026-12-10T18:00:00Z", // 21:00 TSİ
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
    startUtc: "2026-12-10T18:00:00Z", // 21:00 TSİ (Perşembe)
    durationMin: 30,
    channel: "AnyDesk",
    status: "Onaylandı (Demo)",
  },
  {
    id: "APT-DEMO-2",
    customerCode: "M-100001",
    ticketCode: "T-2026-000002",
    startUtc: "2026-12-05T11:00:00Z", // 14:00 TSİ (Cumartesi)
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
