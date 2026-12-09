import { useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router";
import { Menu, X } from "lucide-react";
import { PUBLIC_NAV_LINKS } from "./navigationData";

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5 group focus:outline-none shrink-0">
      <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-extrabold text-sm tracking-tight shrink-0">
        POK
      </span>
      {!compact && (
        <span className="flex flex-col leading-none whitespace-nowrap">
          <span className="text-sm font-bold tracking-wide text-[var(--color-text)] group-hover:text-[var(--color-primary)] transition-colors">
            POK.COM.TR
          </span>
          <span className="text-[10px] text-[var(--color-text-muted)] tracking-wider uppercase mt-0.5">
            Web · Kurulum · Destek
          </span>
        </span>
      )}
    </Link>
  );
}

export function Navigation({ mobile = false, onNavigate }: { mobile?: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Ana menü" className={mobile ? "flex flex-col gap-1" : "hidden xl:flex items-center gap-1"}>
      {PUBLIC_NAV_LINKS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === "/"}
          onClick={onNavigate}
          className={({ isActive }) =>
            `px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              isActive
                ? "text-[var(--color-primary)] bg-[var(--color-surface-elevated)]"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface)]"
            }`
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--color-border)] bg-[var(--color-background)]/95 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <BrandLogo />
        <Navigation />

        <div className="hidden xl:flex items-center gap-2 shrink-0">
          <Link
            to="/panel"
            className="px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap text-[var(--color-text-muted)] hover:text-[var(--color-primary)] border border-[var(--color-border)] hover:border-[var(--color-primary)] transition-colors"
          >
            Panel (Demo)
          </Link>
          <Link
            to="/yonetim"
            className="px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap text-[var(--color-text-muted)] hover:text-[var(--color-primary)] border border-[var(--color-border)] hover:border-[var(--color-primary)] transition-colors"
          >
            Yönetim (Demo)
          </Link>
          <Link
            to="/giris"
            className="px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap text-[var(--color-text)] hover:text-[var(--color-primary)] transition-colors"
          >
            Giriş Yap
          </Link>
          <Link
            to="/kayit"
            className="px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap bg-[var(--color-primary)] text-[var(--color-primary-foreground)] hover:bg-[var(--color-primary-hover)] transition-colors"
          >
            Kayıt Ol
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? "Menüyü kapat" : "Menüyü aç"}
          aria-expanded={mobileOpen}
          className="xl:hidden p-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] cursor-pointer"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="xl:hidden border-t border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-4 space-y-4">
          <Navigation mobile onNavigate={() => setMobileOpen(false)} />
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--color-border)]">
            <Link
              to="/giris"
              onClick={() => setMobileOpen(false)}
              className="text-center py-2 rounded-lg border border-[var(--color-border)] text-sm font-medium text-[var(--color-text)]"
            >
              Giriş Yap
            </Link>
            <Link
              to="/kayit"
              onClick={() => setMobileOpen(false)}
              className="text-center py-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-sm font-semibold"
            >
              Kayıt Ol
            </Link>
            <Link
              to="/panel"
              onClick={() => setMobileOpen(false)}
              className="text-center py-2 rounded-lg bg-[var(--color-surface-elevated)] text-xs text-[var(--color-text-muted)]"
            >
              Müşteri Paneli
            </Link>
            <Link
              to="/yonetim"
              onClick={() => setMobileOpen(false)}
              className="text-center py-2 rounded-lg bg-[var(--color-surface-elevated)] text-xs text-[var(--color-text-muted)]"
            >
              Yönetici Paneli
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-[var(--color-border)] bg-[var(--color-surface)] mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8 text-sm">
        <div className="space-y-3">
          <BrandLogo />
          <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
            POK.COM.TR; web sitesi tasarımı, kurulum/yapılandırma ve aylık 120 dakika AnyDesk uzaktan teknik
            destek sunar. Alan adı, hosting ve e-posta mülkiyeti müşteride kalır.
          </p>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)] mb-3">
            Hizmetler
          </h4>
          <ul className="space-y-2 text-xs text-[var(--color-text-muted)]">
            <li><Link to="/hizmetler/web-sitesi-tasarimi" className="hover:text-[var(--color-text)]">Web Sitesi Tasarımı</Link></li>
            <li><Link to="/hizmetler/kurulum-destegi" className="hover:text-[var(--color-text)]">Kurulum ve Yapılandırma</Link></li>
            <li><Link to="/hizmetler/teknik-destek" className="hover:text-[var(--color-text)]">Uzaktan Teknik Destek</Link></li>
            <li><Link to="/paketler" className="hover:text-[var(--color-text)]">Paketler</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)] mb-3">
            Platform
          </h4>
          <ul className="space-y-2 text-xs text-[var(--color-text-muted)]">
            <li><Link to="/hakkimizda" className="hover:text-[var(--color-text)]">Hakkımızda</Link></li>
            <li><Link to="/portfoy" className="hover:text-[var(--color-text)]">Portföy</Link></li>
            <li><Link to="/sikca-sorulan-sorular" className="hover:text-[var(--color-text)]">Sıkça Sorulan Sorular</Link></li>
            <li><Link to="/iletisim" className="hover:text-[var(--color-text)]">İletişim</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)] mb-3">
            Yasal Bilgiler (Taslak)
          </h4>
          <ul className="space-y-2 text-xs text-[var(--color-text-muted)]">
            <li><Link to="/yasal/kvkk-aydinlatma" className="hover:text-[var(--color-text)]">KVKK Aydınlatma Metni</Link></li>
            <li><Link to="/yasal/gizlilik-politikasi" className="hover:text-[var(--color-text)]">Gizlilik Politikası</Link></li>
            <li><Link to="/yasal/mesafeli-hizmet-sozlesmesi" className="hover:text-[var(--color-text)]">Mesafeli Hizmet Sözleşmesi</Link></li>
            <li><Link to="/yasal/iptal-ve-iade" className="hover:text-[var(--color-text)]">İptal ve İade Koşulları</Link></li>
            <li><Link to="/yasal/teknik-destek-kosullari" className="hover:text-[var(--color-text)]">Teknik Destek Koşulları</Link></li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[var(--color-border)] py-4 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--color-text-muted)]">
          <span>© 2026 POK.COM.TR · Tüm hakları saklıdır.</span>
          <span>Aşama 1 Yerel Geliştirme Sürümü · Saat Dilimi: Europe/Istanbul</span>
        </div>
      </div>
    </footer>
  );
}

export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--color-background)] text-[var(--color-text)]">
      <Header />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
