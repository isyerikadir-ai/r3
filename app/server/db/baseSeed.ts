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
  ];
}
