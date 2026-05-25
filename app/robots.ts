import type { MetadataRoute } from "next";

/**
 * /robots.txt — emitted from this file by Next.js.
 *
 * Internal-only routes (design system showcase, admin, field-rep tool) are
 * disallowed for indexing even though they're also noindex'd at the page level.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/field-rep", "/api", "/tokens", "/_design"],
      },
    ],
    sitemap: "https://haat.shop/sitemap.xml",
  };
}
