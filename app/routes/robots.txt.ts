import { SITE_ORIGIN } from "~/lib/seo";

export function loader() {
  const body = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /panel/",
    "Disallow: /panel",
    "Disallow: /yonetim/",
    "Disallow: /yonetim",
    "Disallow: /giris",
    "Disallow: /kayit",
    "Disallow: /sifremi-unuttum",
    "Disallow: /sifre-sifirla",
    "Disallow: /eposta-dogrula",
    "Disallow: /destek-takip",
    "Disallow: /api/",
    "",
    `Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
    "",
  ].join("\n");

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
