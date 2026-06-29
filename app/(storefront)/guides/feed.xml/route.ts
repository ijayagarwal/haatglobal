import { GUIDES } from "@/lib/guides/registry";
import { buildGuidesRssXml } from "@/lib/guides/rss";

/**
 * /guides/feed.xml — RSS 2.0 feed of every guide. Static (guides are typed
 * data); a static segment, so it wins over the sibling [slug] route.
 */
export const dynamic = "force-static";

export function GET() {
  return new Response(buildGuidesRssXml(GUIDES), {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
