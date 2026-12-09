import type { AppRoleCode } from "~/server/db/schema";

export type AppPermission =
  | "view_own_profile"
  | "view_customers"
  | "manage_customers"
  | "manage_tickets"
  | "manage_appointments"
  | "manage_package_prices"
  | "manage_projects"
  | "manage_orders"
  | "manage_support_minutes"
  | "change_roles"
  | "manage_settings"
  | "view_audit_logs_limited"
  | "view_audit_logs";

const ROLE_PERMISSION_MATRIX: Record<AppRoleCode, ReadonlySet<AppPermission>> = {
  customer: new Set<AppPermission>(["view_own_profile"]),
  support: new Set<AppPermission>([
    "view_own_profile",
    "manage_tickets",
    "manage_appointments",
    "view_audit_logs_limited",
  ]),
  admin: new Set<AppPermission>([
    "view_own_profile",
    "view_customers",
    "manage_customers",
    "manage_tickets",
    "manage_appointments",
    "manage_package_prices",
    "manage_projects",
    "manage_orders",
    "manage_support_minutes",
    "change_roles",
    "manage_settings",
    "view_audit_logs_limited",
    "view_audit_logs",
  ]),
};

/**
 * Birincil sunucu tarafı yetki kontrolü.
 * `support` rolü yalnızca destek/randevu ve sınırlı kayıt yetkisine sahiptir;
 * açık yetki verilmedikçe müşteri listesini göremez, hiçbir koşulda fiyat/rol/ayar değiştiremez.
 */
export function hasPermission(
  role: AppRoleCode,
  permission: AppPermission,
  grantedExtras?: ReadonlySet<AppPermission>,
): boolean {
  if (ROLE_PERMISSION_MATRIX[role]?.has(permission)) {
    return true;
  }
  if (role === "support" && permission === "view_customers" && grantedExtras?.has("view_customers")) {
    return true;
  }
  return false;
}

export function canAccessManagementShell(role: AppRoleCode): boolean {
  return role === "admin" || role === "support";
}
