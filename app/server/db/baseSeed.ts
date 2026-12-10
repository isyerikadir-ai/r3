export interface SeedStatement {
  sql: string;
  params: (now: number) => Array<string | number | null>;
}

const CUSTOMER_PERMS = JSON.stringify([
  "view_own_profile",
  "manage_own_tickets",
  "manage_own_appointments",
]);

const SUPPORT_PERMS = JSON.stringify([
  "view_own_profile",
  "view_customers",
  "manage_tickets",
  "manage_appointments",
  "view_audit_logs_limited",
]);

const ADMIN_PERMS = JSON.stringify([
  "view_own_profile",
  "view_customers",
  "manage_customers",
  "manage_tickets",
  "manage_appointments",
  "manage_package_prices",
  "manage_projects",
  "change_roles",
  "manage_settings",
  "manage_support_minutes",
  "view_audit_logs",
]);

/**
 * Hem yerel SQLite hem Cloudflare D1 üzerinde idempotent başlangıç kayıtlarını
 * (roller, sıra sayaçları, çalışma saatleri ve hizmet kategorileri) oluşturan saf SQL listesi.
 */
export function buildBaseSeedStatements(now: number): Array<{ sql: string; params: Array<string | number | null> }> {
  const defaultDays: Array<{ dow: number; open: number; start: string | null; end: string | null }> = [
    { dow: 0, open: 0, start: null, end: null },
    { dow: 1, open: 0, start: null, end: null },
    { dow: 2, open: 0, start: null, end: null },
    { dow: 3, open: 1, start: "21:00", end: "22:00" },
    { dow: 4, open: 1, start: "21:00", end: "22:00" },
    { dow: 5, open: 1, start: "21:00", end: "22:00" },
    { dow: 6, open: 0, start: null, end: null },
  ];

  return [
    {
      sql: `INSERT OR IGNORE INTO roles (id, code, name, description, permissions_json, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      params: ["role-customer", "customer", "Müşteri", "Varsayılan müşteri hesabı rolü", CUSTOMER_PERMS, now],
    },
    {
      sql: `INSERT OR IGNORE INTO roles (id, code, name, description, permissions_json, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      params: [
        "role-support",
        "support",
        "Destek Personeli",
        "Destek ekibi rolü (fiyat/ayar/rol/dakika hak tanımlama yetkisi yoktur)",
        SUPPORT_PERMS,
        now,
      ],
    },
    {
      sql: `INSERT OR IGNORE INTO roles (id, code, name, description, permissions_json, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      params: ["role-admin", "admin", "Yönetici", "Tam yetkili platform yöneticisi", ADMIN_PERMS, now],
    },
    {
      sql: `INSERT OR IGNORE INTO customer_sequences (key, prefix, current_val, updated_at) VALUES ('customer', 'M-', 100000, ?)`,
      params: [now],
    },
    {
      sql: `INSERT OR IGNORE INTO customer_sequences (key, prefix, current_val, updated_at) VALUES ('order', 'ORD-', 0, ?)`,
      params: [now],
    },
    {
      sql: `INSERT OR IGNORE INTO customer_sequences (key, prefix, current_val, updated_at) VALUES ('ticket', 'T-', 0, ?)`,
      params: [now],
    },
    {
      sql: `INSERT OR IGNORE INTO customer_sequences (key, prefix, current_val, updated_at) VALUES ('inquiry', 'INQ-', 0, ?)`,
      params: [now],
    },
    {
      sql: `INSERT OR IGNORE INTO customer_sequences (key, prefix, current_val, updated_at) VALUES ('appointment', 'RND-', 0, ?)`,
      params: [now],
    },
    ...defaultDays.map((d) => ({
      sql: `INSERT OR IGNORE INTO availability_rules (id, day_of_week, is_open, start_time_tr, end_time_tr, slot_duration_min, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?)`,
      params: [`rule-dow-${d.dow}`, d.dow, d.open, d.start, d.end, now],
    })),
    {
      sql: `INSERT OR IGNORE INTO service_categories (id, slug, name, description, sort_order, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      params: ["cat-web-design", "web_design", "Web Tasarımı", "Kişiye ve kuruma özel web sitesi tasarımı", 1, now, now],
    },
    {
      sql: `INSERT OR IGNORE INTO service_categories (id, slug, name, description, sort_order, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      params: [
        "cat-setup",
        "setup",
        "Kurulum ve Yapılandırma",
        "Alan adı, hosting, DNS, SSL ve kurumsal e-posta kurulumu",
        2,
        now,
        now,
      ],
    },
    {
      sql: `INSERT OR IGNORE INTO service_categories (id, slug, name, description, sort_order, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      params: [
        "cat-support-monthly",
        "support_monthly",
        "Aylık Teknik Destek",
        "Aylık 120 dakika AnyDesk uzaktan teknik destek",
        3,
        now,
        now,
      ],
    },
    {
      sql: `INSERT OR IGNORE INTO service_categories (id, slug, name, description, sort_order, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      params: ["cat-support-extra", "support_extra", "Ek Destek", "Ek 30 / 60 dakika uzaktan destek hizmetleri", 4, now, now],
    },
    // Başlangıç hizmet paketleri (fiyatlar ve Shopier bağlantıları yönetici panelinden girilmek üzere NULL bırakılır)
    {
      sql: `INSERT OR IGNORE INTO service_products (id, category_id, slug, name, description, detailed_description, price_kurus, discounted_price_kurus, currency, vat_display_mode, revision_limit, page_limit, support_minutes, extra_minutes_amount, icon_name, is_featured, catalog_status, is_active, shopier_product_ref, shopier_checkout_url, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, 'TRY', 'excluded_note', ?, ?, ?, ?, ?, ?, 'pending_config', 1, NULL, NULL, ?, ?, ?)`,
      params: [
        "prod-web-baslangic",
        "cat-web-design",
        "web-tasarim-baslangic",
        "Kişisel & Tanıtım Web Sitesi",
        "Bireysel markalar, serbest çalışanlar ve portföy ihtiyaçları için modern, mobil uyumlu web sitesi.",
        "HTML, CSS, JavaScript ve ihtiyaca göre PHP ile geliştirilen, temel SEO yapılandırması ve iletişim formu içeren kişiye özel tanıtım sitesi. Müşterinin kendi hosting hesabına kurulur.",
        null,
        null,
        null,
        null,
        "Globe",
        0,
        1,
        now,
        now,
      ],
    },
    {
      sql: `INSERT OR IGNORE INTO service_products (id, category_id, slug, name, description, detailed_description, price_kurus, discounted_price_kurus, currency, vat_display_mode, revision_limit, page_limit, support_minutes, extra_minutes_amount, icon_name, is_featured, catalog_status, is_active, shopier_product_ref, shopier_checkout_url, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, 'TRY', 'excluded_note', ?, ?, ?, ?, ?, ?, 'pending_config', 1, NULL, NULL, ?, ?, ?)`,
      params: [
        "prod-web-kurumsal",
        "cat-web-design",
        "web-tasarim-kurumsal",
        "Kurumsal Web Sitesi Paketi",
        "Şirketler ve hizmet işletmeleri için hızlı, SEO odaklı, güven veren kurumsal web sitesi.",
        "Kuruma özel çok sayfalı web tasarımı, menü mimarisi, temel SEO yapılandırması, revizyon süreci yönetimi ve müşterinin kendi hosting hesabında yayına alma hizmeti.",
        null,
        null,
        null,
        null,
        "Layout",
        1,
        2,
        now,
        now,
      ],
    },
    {
      sql: `INSERT OR IGNORE INTO service_products (id, category_id, slug, name, description, detailed_description, price_kurus, discounted_price_kurus, currency, vat_display_mode, revision_limit, page_limit, support_minutes, extra_minutes_amount, icon_name, is_featured, catalog_status, is_active, shopier_product_ref, shopier_checkout_url, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, 'TRY', 'excluded_note', ?, ?, ?, ?, ?, ?, 'pending_config', 1, NULL, NULL, ?, ?, ?)`,
      params: [
        "prod-kurulum-destegi",
        "cat-setup",
        "kurulum-yapilandirma",
        "Kurulum ve Yapılandırma Desteği",
        "Müşterinin kendi adına aldığı domain, hosting, DNS, SSL ve kurumsal e-posta kurulumu için teknik destek.",
        "Alan adı ve hosting satın alma rehberliği, DNS/nameserver yönlendirme, SSL kurulumu, IMAP/POP3/SMTP ile Outlook, Thunderbird, Windows, macOS, Linux, Android ve iOS e-posta yapılandırması.",
        null,
        null,
        null,
        null,
        "Settings",
        0,
        3,
        now,
        now,
      ],
    },
    {
      sql: `INSERT OR IGNORE INTO service_products (id, category_id, slug, name, description, detailed_description, price_kurus, discounted_price_kurus, currency, vat_display_mode, revision_limit, page_limit, support_minutes, extra_minutes_amount, icon_name, is_featured, catalog_status, is_active, shopier_product_ref, shopier_checkout_url, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, 'TRY', 'excluded_note', ?, ?, ?, ?, ?, ?, 'pending_config', 1, NULL, NULL, ?, ?, ?)`,
      params: [
        "prod-destek-120",
        "cat-support-monthly",
        "aylik-uzaktan-destek-120",
        "Aylık Uzaktan Teknik Destek (120 Dakika)",
        "Aylık 120 dakika (2 saat) AnyDesk ve teknik çözüm hakkı; WhatsApp Business ve müşteri paneli üzerinden takip.",
        "Windows, macOS ve Linux sistemlerde AnyDesk ile güvenli uzaktan bağlantı, e-posta, internet, DNS, hosting ve küçük web sitesi bakım işlemleri için aylık 120 dakikalık teknik destek paketi.",
        null,
        null,
        120,
        null,
        "Headphones",
        1,
        4,
        now,
        now,
      ],
    },
    // Paket kapsam içi ve kapsam dışı maddeleri
    ...[
      ["feat-wb-1", "prod-web-baslangic", "included", "İhtiyaca uygun özel web tasarımı ve mobil/tablet uyumlu arayüz", 1],
      ["feat-wb-2", "prod-web-baslangic", "included", "HTML, CSS, JavaScript ve gerektiğinde PHP geliştirme", 2],
      ["feat-wb-3", "prod-web-baslangic", "included", "Temel SEO yapılandırması ve iletişim formu kurulumu", 3],
      ["feat-wb-4", "prod-web-baslangic", "included", "Müşterinin kendi hosting hesabına kurulum, SSL kontrolü ve kullanım bilgilendirmesi", 4],
      ["feat-wb-x1", "prod-web-baslangic", "excluded", "Alan adı ve hosting satın alma bedeli (müşteriye aittir)", 1],
      ["feat-wb-x2", "prod-web-baslangic", "excluded", "Kurumsal e-posta istemci kurulumları (ayrı kurulum paketi)", 2],

      ["feat-wk-1", "prod-web-kurumsal", "included", "Kuruma özel çok sayfalı web tasarımı ve sayfa/içerik düzenlemeleri", 1],
      ["feat-wk-2", "prod-web-kurumsal", "included", "HTML, CSS, JavaScript ve gerektiğinde PHP geliştirme", 2],
      ["feat-wk-3", "prod-web-kurumsal", "included", "Temel SEO yapılandırması, belirlenen kapsam dahilinde revizyonlar", 3],
      ["feat-wk-4", "prod-web-kurumsal", "included", "Müşterinin kendi hosting hesabına kurulum, yayına hazırlama ve teslim sonrası bilgilendirme", 4],
      ["feat-wk-x1", "prod-web-kurumsal", "excluded", "Alan adı, hosting ve kurumsal e-posta abonelik ücretleri (müşteriye aittir)", 1],
      ["feat-wk-x2", "prod-web-kurumsal", "excluded", "Üçüncü parti ücretli eklenti, tema veya lisans maliyetleri", 2],

      ["feat-kr-1", "prod-kurulum-destegi", "included", "Domain ve hosting seçiminde rehberlik (mülkiyet müşteride kalır)", 1],
      ["feat-kr-2", "prod-kurulum-destegi", "included", "DNS, nameserver yapılandırması ve SSL kurulumu", 2],
      ["feat-kr-3", "prod-kurulum-destegi", "included", "IMAP, POP3 ve SMTP kurumsal e-posta ayarları (Outlook ve Thunderbird)", 3],
      ["feat-kr-4", "prod-kurulum-destegi", "included", "Windows, macOS, Linux, Android ve iOS cihazlarda e-posta yapılandırması", 4],
      ["feat-kr-x1", "prod-kurulum-destegi", "excluded", "Alan adı, hosting ve e-posta sağlayıcı abonelik ücretleri", 1],
      ["feat-kr-x2", "prod-kurulum-destegi", "excluded", "Sağlayıcı kaynaklı sunucu donanım arızaları", 2],

      ["feat-ds-1", "prod-destek-120", "included", "Aylık 120 dakika (2 saat) AnyDesk ile uzaktan bağlantı teknik desteği", 1],
      ["feat-ds-2", "prod-destek-120", "included", "WhatsApp Business ve müşteri paneli üzerinden destek talebi ve süre takibi", 2],
      ["feat-ds-3", "prod-destek-120", "included", "Windows, macOS ve Linux yazılım ve yapılandırma desteği", 3],
      ["feat-ds-4", "prod-destek-120", "included", "E-posta, internet, DNS, hosting ve küçük web sitesi bakım işlemleri", 4],
      ["feat-ds-x1", "prod-destek-120", "excluded", "Donanım tamiri ve fiziksel parça değişimi", 1],
      ["feat-ds-x2", "prod-destek-120", "excluded", "Profesyonel veri kurtarma ve büyük ölçekli sunucu yönetimi", 2],
      ["feat-ds-x3", "prod-destek-120", "excluded", "Mevcut destek kapsamını aşan özel yazılım geliştirmeleri", 3],
    ].map(([id, productId, featureType, text, sortOrder]) => ({
      sql: `INSERT OR IGNORE INTO service_features (id, product_id, feature_type, text, sort_order) VALUES (?, ?, ?, ?, ?)`,
      params: [id, productId, featureType, text, sortOrder],
    })),
  ];
}
