import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { Alert, Badge, Button, Card, EmptyState, LoadingState, ToastProvider } from "~/components/ui";
import { CUSTOMER_MENU_ITEMS, ADMIN_MENU_ITEMS } from "~/components/layout";
import { buildPageMeta } from "~/lib/seo";
import { formatCurrencyTry, formatDateTimeIstanbul } from "~/lib/format";
import {
  MOCK_FAQS,
  MOCK_PACKAGES,
  MOCK_PORTFOLIO,
  PACKAGE_CATEGORIES,
  PORTFOLIO_CATEGORIES,
} from "~/data/mock/pokData";
import PortfoyPage from "~/routes/portfoy";
import PaketlerPage from "~/routes/paketler";
import SssPage from "~/routes/sss";
import KayitPage from "~/routes/kayit";
import GirisPage from "~/routes/giris";
import { createMemoryRouter, RouterProvider } from "react-router";

describe("POK Siyah-Sarı Tasarım Sistemi ve Ortak Bileşenler", () => {
  it("Button, Badge, Alert, Card, LoadingState ve EmptyState bileşenlerini doğru render eder", () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <Card>
            <Badge variant="brand">POK</Badge>
            <Button>İşlemi Başlat</Button>
            <Alert variant="warning" title="Demo Uyarı">
              Örnek mesaj
            </Alert>
            <LoadingState label="Yükleniyor testi" />
            <EmptyState title="Kayıt yok" description="Açıklama" />
          </Card>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("button", { name: "İşlemi Başlat" })).toBeInTheDocument();
    expect(screen.getByText("Demo Uyarı")).toBeInTheDocument();
    expect(screen.getByText("Yükleniyor testi")).toBeInTheDocument();
    expect(screen.getByText("Kayıt yok")).toBeInTheDocument();
  });

  it("Müşteri panelinde 14 menü, yönetici panelinde 21 menü eksiksiz tanımlıdır", () => {
    expect(CUSTOMER_MENU_ITEMS).toHaveLength(14);
    expect(ADMIN_MENU_ITEMS).toHaveLength(21);
  });

  it("SEO meta yardımcısı Open Graph, Twitter Card, canonical ve noindex üretir", () => {
    const publicMeta = buildPageMeta({
      title: "Hizmetler",
      description: "Açıklama",
      path: "/hizmetler",
    });
    expect(publicMeta).toContainEqual({ name: "robots", content: "index, follow" });
    expect(publicMeta).toContainEqual({ name: "twitter:card", content: "summary_large_image" });
    expect(publicMeta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://pok.com.tr/hizmetler",
    });

    const panelMeta = buildPageMeta({
      title: "Panel",
      description: "Özel",
      path: "/panel",
      noIndex: true,
    });
    expect(panelMeta).toContainEqual({ name: "robots", content: "noindex, nofollow" });
  });

  it("Sabit fiyat uydurmaz; 4 paket kategorisi, 5 portföy kategorisi ve 15 SSS sorusu içerir", () => {
    expect(PACKAGE_CATEGORIES).toHaveLength(4);
    expect(PORTFOLIO_CATEGORIES).toEqual(["Tümü", "Kurumsal", "Kişisel", "Portföy", "Blog", "Diğer"]);
    expect(MOCK_FAQS).toHaveLength(15);
    for (const pkg of MOCK_PACKAGES) {
      expect(pkg.priceKurus).toBeNull();
      expect(pkg.included.length).toBeGreaterThan(0);
      expect(pkg.excluded.length).toBeGreaterThan(0);
    }
    for (const item of MOCK_PORTFOLIO) {
      expect(item.isConcept).toBe(true);
    }
    expect(formatCurrencyTry(null)).toBe("Yönetici tarafından belirlenecek");
    expect(formatCurrencyTry(150000)).toContain("1.500,00");
    expect(formatDateTimeIstanbul("2026-12-10T18:00:00Z")).toContain("21:00");
  });

  it("Portföy, Paketler ve SSS sayfalarındaki kategori filtreleri etkileşimli çalışır", async () => {
    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: (
            <ToastProvider>
              <PortfoyPage />
              <PaketlerPage />
              <SssPage />
            </ToastProvider>
          ),
          loader: () => ({
            categories: [
              { id: "cat-support-monthly", slug: "support_monthly", name: "Aylık Teknik Destek" },
            ],
            dbProducts: [
              {
                id: "prod-destek-120",
                slug: "aylik-uzaktan-destek-120",
                name: "Aylık Uzaktan Teknik Destek (120 Dakika)",
                description: "Aylık 120 dakika AnyDesk ve teknik destek.",
                detailedDescription: null,
                categorySlug: "support_monthly",
                categoryName: "Aylık Teknik Destek",
                priceKurus: null,
                discountedPriceKurus: null,
                currency: "TRY",
                vatDisplayMode: "excluded_note",
                pageLimit: null,
                revisionLimit: null,
                supportMinutes: 120,
                extraMinutesAmount: null,
                iconName: "Headphones",
                isFeatured: true,
                catalogStatus: "pending_config",
                hasCheckoutUrl: false,
                includedFeatures: ["120 dakika AnyDesk desteği"],
                excludedFeatures: ["Donanım tamiri"],
              },
            ],
            orderKeys: {},
            preselectedSlug: null,
            isAuthenticated: false,
          }),
          HydrateFallback: () => null,
        },
      ],
      { initialEntries: ["/"] },
    );
    render(<RouterProvider router={router} />);

    fireEvent.click(await screen.findByRole("tab", { name: "Blog" }));
    expect(screen.getByText(/Teknik Yayın & Bilgi Merkezi Blog Konsepti/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Aylık Teknik Destek" }));
    expect(screen.getByText(/Aylık Uzaktan Teknik Destek \(120 Dakika\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /AnyDesk ile nasıl destek alırım\?/i }));
    expect(screen.getByText(/Müşteri onayı olmadan bağlantı kurulmaz/i)).toBeInTheDocument();
  });

  it("Kayıt ve Giriş sayfaları form etiketleri, yardım metinleri ve erişilebilir düğmelerle render edilir", () => {
    const router = createMemoryRouter(
      [
        { path: "/kayit", element: <KayitPage /> },
        { path: "/giris", element: <GirisPage />, loader: () => ({ redirectTo: "/panel" }) },
      ],
      { initialEntries: ["/kayit"] },
    );
    render(<RouterProvider router={router} />);
    expect(screen.getByLabelText(/^Ad/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/E-posta Adresi/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Kayıt Ol ve Doğrulama Bağlantısı Gönder/i })).toBeInTheDocument();
  });
});
