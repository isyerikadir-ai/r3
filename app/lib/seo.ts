import type { MetaDescriptor } from "react-router";

const SITE_ORIGIN = "https://pok.com.tr";
const SITE_BRAND = "POK";

export interface PageSeoOptions {
  title: string;
  description: string;
  path: string;
  noIndex?: boolean;
}

/**
 * Her rota için benzersiz title, description, canonical ve robots meta etiketleri üretir.
 */
export function buildPageMeta({
  title,
  description,
  path,
  noIndex = false,
}: PageSeoOptions): MetaDescriptor[] {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const canonicalUrl = `${SITE_ORIGIN}${normalizedPath === "/" ? "" : normalizedPath}`;
  const fullTitle = title.includes(SITE_BRAND) ? title : `${title} | ${SITE_BRAND}`;

  const descriptors: MetaDescriptor[] = [
    { title: fullTitle },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: canonicalUrl },
    { property: "og:title", content: fullTitle },
    { property: "og:description", content: description },
    { property: "og:url", content: canonicalUrl },
    { property: "og:type", content: "website" },
    { property: "og:locale", content: "tr_TR" },
  ];

  if (noIndex) {
    descriptors.push({ name: "robots", content: "noindex, nofollow" });
  } else {
    descriptors.push({ name: "robots", content: "index, follow" });
  }

  return descriptors;
}
