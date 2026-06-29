/**
 * RSS 2.0 feed for the /guides hub.
 *
 * Pure string builder (no DB, no env) so it renders identically in the route
 * handler and in tests. Lets feed readers, content aggregators, and email
 * tools pull new guides automatically — a small, free distribution surface.
 */

import { siteInfo } from "@/lib/site-info";
import type { Guide } from "./types";

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case "'":
        return "&apos;";
      default:
        return "&quot;";
    }
  });
}

export function buildGuidesRssXml(guides: Guide[]): string {
  const base = siteInfo.url;
  const items = guides
    .map((g) => {
      const url = `${base}/guides/${g.slug}`;
      const pubDate = new Date(`${g.updatedAt}T00:00:00Z`).toUTCString();
      return `    <item>
      <title>${escapeXml(g.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <category>${escapeXml(g.category)}</category>
      <pubDate>${pubDate}</pubDate>
      <description>${escapeXml(g.description)}</description>
    </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(siteInfo.brandName)} guides</title>
    <link>${base}/guides</link>
    <atom:link href="${base}/guides/feed.xml" rel="self" type="application/rss+xml" />
    <description>Guides for selling globally from India and buying authentic Indian crafts.</description>
    <language>en</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}
