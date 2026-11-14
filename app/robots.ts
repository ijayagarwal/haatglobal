import type { MetadataRoute } from "next";
import { siteInfo } from "@/lib/site-info";

/**
 * /robots.txt — emitted from this file by Next.js.
 *
 * Two audiences now, not one.
 *
 * SEARCH CRAWLERS get the same rules they always did: everything except the
 * internal surfaces (admin, field-rep, raw API, design showcase).
 *
 * AI CRAWLERS are split deliberately, because they are not one thing:
 *
 *   • RETRIEVAL bots fetch a page at question time to answer someone and
 *     cite the source. OAI-SearchBot, PerplexityBot, Claude-SearchBot and
 *     the on-demand user agents are how haat gets quoted inside ChatGPT,
 *     Perplexity and Claude. Being cited there is distribution we cannot buy,
 *     and refusing them is refusing the traffic. They are allowed explicitly
 *     rather than by silence, so the intent survives any future tightening
 *     of the wildcard rule.
 *
 *   • TRAINING bots ingest pages into a model. GPTBot, ClaudeBot,
 *     Google-Extended and CCBot are also allowed — a marketplace nobody has
 *     ever read about is a marketplace no assistant can recommend, and the
 *     seller stories and craft guides here are exactly the material we want
 *     an assistant to have absorbed. This is a considered trade, not an
 *     oversight: if that calculus changes, disallow them here.
 *
 * The one thing every bot is refused is the internal surface, which is the
 * same list search engines get. Nothing is hidden from an AI crawler that a
 * human visitor can see — cloaking is both against the rules and pointless.
 */

/** Fetch a page to answer a live question, and cite it. */
const RETRIEVAL_AGENTS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Applebot-Extended",
];

/** Ingest pages into a model's training corpus. */
const TRAINING_AGENTS = ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot", "Amazonbot"];

/**
 * Routes no crawler should spend budget on.
 *
 * Two kinds. The first four are staff-only surfaces. The rest are per-buyer
 * pages — a cart, a checkout, an order, an account — which are behind auth
 * and so render a redirect to a crawler rather than content. Nothing is
 * leaked by omitting them, but Google will happily burn crawl budget
 * rediscovering that /account/addresses is a login wall, and a soft-404'd
 * /checkout in the index is not a look worth having when a campaign is
 * driving traffic at the site.
 */
const INTERNAL = [
  "/admin",
  "/field-rep",
  "/api",
  "/tokens",
  "/_design",
  "/account",
  // Ambassador studio (signed-in), short links (redirects) and resale pages
  // (one person's price for a catalogue piece — canonical is the product).
  "/ambassador/",
  "/a/",
  "/r/",
  "/cart",
  "/checkout",
  "/orders",
];

/**
 * Crawl traps: infinite URL spaces that only re-sort or re-filter pages a
 * crawler can already reach. Search results, and any URL with a query string
 * (filters, sort, price bands, pagination, referral codes), multiply each
 * category into endless variants, and every variant is a full server render.
 * Bots walking them used up the hosting CPU allowance and took the site down
 * (2026-11-14). Every canonical page stays crawlable, and the sitemap lists
 * every product, so nothing worth indexing is lost. ("/*?" is understood by
 * Google, Bing and the major AI crawlers; the longer rule beats allow "/".)
 */
const CRAWL_TRAPS = ["/search", "/*?"];

const DISALLOW = [...INTERNAL, ...CRAWL_TRAPS];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: DISALLOW },
      { userAgent: RETRIEVAL_AGENTS, allow: "/", disallow: DISALLOW },
      { userAgent: TRAINING_AGENTS, allow: "/", disallow: DISALLOW },
    ],
    sitemap: `${siteInfo.url}/sitemap.xml`,
    host: siteInfo.url,
  };
}
