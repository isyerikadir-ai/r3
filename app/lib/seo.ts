import type { MetaDescriptor } from "react-router";

export const SITE_ORIGIN = "https://pok.com.tr";
export const SITE_BRAND = "POK";

export interface PublicRouteEntry {
  path: string;
  priority: string;
  changefreq: "weekly" | "monthly";
}

/**
 * Yalnızca Google tarafından indekslenmesi hedeflenen herkese açık sayfalar.
 * Kayıt, giriş, müşteri paneli ve yönetici paneli burada yer almaz.
 */
export const PUBLIC_INDEXABLE_ROUTES: PublicRouteEntry[] = [
  { path: "/", priority: "1.0", changefreq: "weekly" },
  { path: "/hizmetler", priority: "0.9", changefreq: "weekly" },
  { path: "/hizmetler/web-sitesi-tasarimi", priority: "0.9", changefreq: "weekly" },
  { path: "/hizmetler/kurulum-destegi", priority: "0.9", changefreq: "weekly" },
  { path: "/hizmetler/teknik-destek", priority: "0.9", changefreq: "weekly" },
  { path: "/paketler", priority: "0.9", changefreq: "weekly" },
  { path: "/portfoy", priority: "0.8", changefreq: "monthly" },
  { path: "/sikca-sorulan-sorular", priority: "0.8", changefreq: "monthly" },
  { path: "/hakkimizda", priority: "0.7", changefreq: "monthly" },
  { path: "/iletisim", priority: "0.7", changefreq: "monthly" },
];

export interface PageSeoOptions {
  title: string;
  description: string;
  path: string;
  noIndex?: boolean;
}

/**
 * Her rota için benzersiz title, description, canonical, Open Graph,
 * Twitter Card ve robots meta etiketlerini merkezi olarak üretir.
 */
export function buildPageMeta({
  title,
  description,
  path,
  noIndex = false,
}: PageSeoOptions): MetaDescriptor[] {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const isPrivatePath =
    /^\/(?:panel|yonetim|api)(?:\/|$)/.test(normalizedPath) ||
    ["/giris", "/kayit", "/sifremi-unuttum", "/sifre-sifirla", "/eposta-dogrula", "/destek-takip"].includes(normalizedPath);
  const shouldNoIndex = noIndex || isPrivatePath;
  const canonicalUrl = `${SITE_ORIGIN}${normalizedPath === "/" ? "" : normalizedPath}`;
  const fullTitle = title.includes(SITE_BRAND) ? title : `${title} | ${SITE_BRAND}`;

  const descriptors: MetaDescriptor[] = [
    { title: fullTitle },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: canonicalUrl },
    { property: "og:site_name", content: "POK.COM.TR" },
    { property: "og:title", content: fullTitle },
    { property: "og:description", content: description },
    { property: "og:url", content: canonicalUrl },
    { property: "og:type", content: "website" },
    { property: "og:locale", content: "tr_TR" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: fullTitle },
    { name: "twitter:description", content: description },
  ];

  if (shouldNoIndex) {
    descriptors.push({ name: "robots", content: "noindex, nofollow" });
  } else {
    descriptors.push({ name: "robots", content: "index, follow" });
  }

  return descriptors;
}

export function buildOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "POK",
    url: SITE_ORIGIN,
    description:
      "Kişiye özel web sitesi tasarımı, alan adı/hosting/e-posta kurulum desteği ve aylık 120 dakika AnyDesk uzaktan teknik destek platformu.",
  };
}

export function buildWebSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "POK.COM.TR",
    url: SITE_ORIGIN,
    inLanguage: "tr-TR",
  };
}

export function buildServiceJsonLd(opts: {
  name: string;
  description: string;
  path: string;
  serviceType: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: opts.name,
    description: opts.description,
    serviceType: opts.serviceType,
    areaServed: "TR",
    url: `${SITE_ORIGIN}${opts.path}`,
    provider: {
      "@type": "Organization",
      name: "POK",
      url: SITE_ORIGIN,
    },
  };
}

export function buildFaqJsonLd(items: Array<{ q: string; a: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };
}
