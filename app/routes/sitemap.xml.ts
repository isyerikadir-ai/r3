import { PUBLIC_INDEXABLE_ROUTES, SITE_ORIGIN } from "~/lib/seo";

export function loader() {
  const urls = PUBLIC_INDEXABLE_ROUTES.map((entry) => {
    const loc = `${SITE_ORIGIN}${entry.path === "/" ? "" : entry.path}`;
    return [
      "  <url>",
      `    <loc>${loc}</loc>`,
      `    <changefreq>${entry.changefreq}</changefreq>`,
      `    <priority>${entry.priority}</priority>`,
      "  </url>",
    ].join("\n");
  }).join("\n");

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    "</urlset>",
    "",
  ].join("\n");

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
