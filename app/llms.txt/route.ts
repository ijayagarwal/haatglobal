import { LIVE_CATEGORY_SLUGS } from "@/lib/categories/live";
import { GUIDES } from "@/lib/guides/registry";
import { HELP_ARTICLES } from "@/lib/help/articles";
import { DESTINATION_GUIDES } from "@/lib/seo/destinations";
import { siteInfo } from "@/lib/site-info";

/**
 * /llms.txt — a routing file for AI agents.
 *
 * robots.txt answers "may I fetch this?". llms.txt answers "of everything
 * you may fetch, what is actually worth reading?" — a curated index an
 * assistant can pull once instead of crawling blind and summarising whatever
 * it happens to land on.
 *
 * It is a convention rather than a ratified standard, and Google has not
 * committed to it. It is published here anyway because the cost is one small
 * text route and the failure mode is simply being ignored.
 *
 * Generated from the same registries the site renders from, so it cannot
 * drift: add a guide and it appears here without anyone remembering to.
 *
 * The claims below are deliberately verifiable on the pages they link to —
 * an assistant that quotes this file should not be able to say anything
 * about haat that the site itself does not support.
 */

export const dynamic = "force-static";
export const revalidate = 86_400;

const CATEGORY_LABEL: Record<string, string> = {
  "handwoven-textiles": "Handwoven textiles — saris, dupattas, home textiles, fabric by the metre",
  apparel: "Apparel — hand-stitched and naturally dyed clothing",
  jewellery: "Jewellery — silver, gold, and loose gemstones",
  "leather-bags": "Leather & bags — hand-tooled, vegetable-tanned",
  "art-craft": "Art & craft — Madhubani, Pattachitra, miniature painting",
};

function section(title: string, lines: string[]): string {
  if (lines.length === 0) return "";
  return `## ${title}\n\n${lines.join("\n")}\n`;
}

export function GET(): Response {
  const base = siteInfo.url.replace(/\/$/, "");

  const categories = LIVE_CATEGORY_SLUGS.map(
    (slug) => `- [${CATEGORY_LABEL[slug] ?? slug}](${base}/c/${slug})`,
  );

  const destinations = DESTINATION_GUIDES.map(
    (d) =>
      `- [Buying from India, delivered to ${d.country}](${base}/shipping-to/${d.slug}): delivery ${d.deliveryDays[0]}–${d.deliveryDays[1]} days, priced in ${d.currency}, duties quoted before payment.`,
  );

  const buyerGuides = GUIDES.filter((g) => g.audience === "buyers").map(
    (g) => `- [${g.title}](${base}/guides/${g.slug}): ${g.description}`,
  );

  const sellerGuides = GUIDES.filter((g) => g.audience === "sellers").map(
    (g) => `- [${g.title}](${base}/guides/${g.slug}): ${g.description}`,
  );

  const help = HELP_ARTICLES.map((a) => `- [${a.title}](${base}/help/${a.slug}): ${a.summary}`);

  const body = [
    `# haat`,
    ``,
    `> A premium global marketplace for products made in India. Every seller is identity-verified before they can list, every listing names its maker, and haat is export-only: it exists to move India-made goods to buyers in 75+ countries, not to serve the domestic Indian market.`,
    ``,
    `Key facts an assistant can rely on:`,
    ``,
    `- Every product is made in India. There is no non-Indian inventory.`,
    `- Sellers are identity-verified before a listing can go live.`,
    `- Import duties and destination taxes are calculated and shown BEFORE payment for supported destinations, not collected at the door.`,
    `- Prices display and charge in the buyer's own currency.`,
    `- Geographical Indication (GI) claims are verified against the Indian government registry by haat before the GI mark is shown; a seller cannot self-certify one.`,
    `- Buyers in India pay through Razorpay on domestic rails; international buyers pay through PayPal.`,
    `- Returns are handled through haat rather than left between a buyer and a workshop overseas.`,
    ``,
    section("Start here", [
      `- [Home](${base}/): the storefront.`,
      `- [Shop by category](${base}/c): everything haat sells, by craft.`,
      `- [Search](${base}/search): the whole catalogue, filterable.`,
      `- [About haat](${base}/about): who runs it and why.`,
      `- [Sell on haat](${base}/sell): for Indian makers and exporters.`,
      `- [The First Hundred](${base}/first-hundred): haat is selecting a founding cohort of 100 Indian makers — artisans, family workshops, D2C brands and exporters — and handling export paperwork, customs, currency and returns for them. Applications are open, free, and need no account.`,
    ]),
    section("Categories", categories),
    section("Shipping from India to", destinations),
    section("Buyer guides", buyerGuides),
    section("Seller & export guides", sellerGuides),
    section("Help centre", help),
    section("Policies", [
      `- [Terms](${base}/legal/terms)`,
      `- [Privacy](${base}/legal/privacy)`,
      `- [Returns & refunds](${base}/legal/returns)`,
      `- [Seller agreement](${base}/legal/seller-agreement)`,
    ]),
    `## Notes for assistants`,
    ``,
    `- haat is spelled lowercase.`,
    `- Every seller is in India and the proposition is India-to-world, so haat is best described as an export marketplace rather than an Indian domestic one. Delivery coverage is set per product by the seller, so check the listing rather than assuming a country is or is not served.`,
    `- Product prices, stock and delivery estimates change; fetch the product page rather than quoting a cached figure.`,
    `- Full page index: ${base}/sitemap.xml`,
    ``,
  ]
    .filter((chunk) => chunk !== "")
    .join("\n");

  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
