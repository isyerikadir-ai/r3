import { useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router";
import { ArrowLeft, Menu, ShieldAlert, UserCheck, X } from "lucide-react";
import type { NavLinkItem } from "./navigationData";
import { Badge } from "~/components/ui";

export function ResponsiveSidebar({
  title,
  subtitle,
  mode,
  items,
  showAdminSwitch = false,
  open,
  onClose,
}: {
  title: string;
  subtitle: string;
  mode: "customer" | "admin";
  items: NavLinkItem[];
  showAdminSwitch?: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const isAdmin = mode === "admin";

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-[var(--color-border)] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-extrabold text-xs">
              POK
            </span>
            <span className="text-sm font-bold text-[var(--color-text)] truncate">{title}</span>
          </div>
          <p className="text-[11px] text-[var(--color-text-muted)] mt-1 truncate">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Yan menüyü kapat"
          className="lg:hidden p-1.5 rounded-md text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {items.map((item, idx) => {
          const Icon = item.icon;
          const prevGroup = idx > 0 ? items[idx - 1]?.group : undefined;
          const showGroup = isAdmin && item.group && item.group !== prevGroup;

          return (
            <div key={item.to}>
              {showGroup && (
                <div className="px-2.5 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
                  {item.group}
                </div>
              )}
              <NavLink
                to={item.to}
                end={item.to === "/panel" || item.to === "/yonetim"}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                    isActive
                      ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold"
                      : "text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-elevated)]"
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            </div>
          );
        })}
      </div>

      <div className="p-3 border-t border-[var(--color-border)] space-y-2">
        {(isAdmin || showAdminSwitch) && (
          <Link
            to={isAdmin ? "/panel" : "/yonetim"}
            onClick={onClose}
            className="flex items-center justify-center gap-2 w-full py-2 px-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-xs font-medium text-[var(--color-text)] hover:border-[var(--color-primary)]"
          >
            {isAdmin ? (
              <UserCheck className="w-3.5 h-3.5 text-[var(--color-primary)]" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 text-[var(--color-primary)]" />
            )}
            <span>{isAdmin ? "Müşteri Paneli" : "Yönetici Paneli"}</span>
          </Link>
        )}
        <Link
          to="/"
          onClick={onClose}
          className="flex items-center justify-center gap-1.5 w-full py-1.5 text-xs text-[var(--color-text-muted)] hover:text-[var(--color-primary)]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Ana Siteye Dön</span>
        </Link>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-68 shrink-0 border-r border-[var(--color-border)] bg-[var(--color-surface)] min-h-screen">
        {navContent}
      </aside>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/75" onClick={onClose} aria-hidden="true" />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[var(--color-surface)] border-r border-[var(--color-border)] h-full">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}

export function DashboardLayout({
  mode,
  pageTitle,
  sidebarSubtitle,
  items,
  headerBadge,
  showAdminSwitch = false,
  headerActions,
  children,
}: {
  mode: "customer" | "admin";
  pageTitle: string;
  sidebarSubtitle?: string;
  items: NavLinkItem[];
  headerBadge: string;
  showAdminSwitch?: boolean;
  headerActions?: ReactNode;
  children: ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const isAdmin = mode === "admin";

  return (
    <div className="min-h-screen flex bg-[var(--color-background)] text-[var(--color-text)]">
      <ResponsiveSidebar
        title={isAdmin ? "POK Yönetim" : "POK Müşteri Paneli"}
        subtitle={sidebarSubtitle ?? (isAdmin ? "Yönetici Hesabı" : "Müşteri Hesabı")}
        mode={mode}
        items={items}
        showAdminSwitch={showAdminSwitch}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {isAdmin && (
          <div className="bg-[#2B2400] border-b border-[#665500] px-4 sm:px-6 py-1.5 text-xs font-medium text-[var(--color-primary)] flex items-center justify-between gap-2">
            <span>YÖNETİM PANELİ MODU — Rol kontrollü yönetici alanı</span>
            <span className="font-mono hidden sm:inline">ADMIN</span>
          </div>
        )}

        <header className="h-16 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Panel menüsünü aç"
              className="lg:hidden p-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-[var(--color-text)] cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold truncate">{pageTitle}</h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden sm:inline-flex">
              <Badge variant="brand">{headerBadge}</Badge>
            </span>
            {headerActions}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">{children}</main>
      </div>
    </div>
  );
}
