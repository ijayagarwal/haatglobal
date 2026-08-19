/**
 * Help-corpus articles — Plan P5.C081.
 *
 * Build Spec §13.3 calls for 20 seed articles covering common
 * buyer / seller / B2B questions. Stored inline as typed
 * objects rather than markdown files so:
 *   • TypeScript catches schema drift at build time
 *   • The AI-deflection helper (P5.C083) ingests the corpus
 *     without a markdown parser dependency
 *   • Search + tag filters stay trivial
 *
 * Editorial voice: short, plain, actionable. No marketing copy.
 * Build Spec §17.2's editorial restraint applies here too.
 */

/**
 * When this corpus was last reviewed end-to-end, ISO yyyy-mm-dd.
 *
 * Corpus-level rather than per-article because that is the truth: these are
 * maintained as one set and re-read together. It feeds Article.dateModified
 * so a retrieval engine can judge how current an answer is — an undated page
 * is one a cautious model will decline to quote on anything time-sensitive,
 * and duty and shipping answers are exactly that.
 *
 * Bump this whenever you edit any article below.
 */
export const HELP_CORPUS_REVIEWED = "2026-08-19";

export type HelpCategory = "buying" | "selling" | "payments" | "shipping" | "returns" | "b2b";

export const HELP_CATEGORIES: Array<{ key: HelpCategory; label: string }> = [
  { key: "buying", label: "Buying" },
  { key: "selling", label: "Selling" },
  { key: "payments", label: "Payments" },
  { key: "shipping", label: "Shipping" },
  { key: "returns", label: "Returns" },
  { key: "b2b", label: "Trade (B2B)" },
];

export type HelpArticle = {
  slug: string;
  title: string;
  category: HelpCategory;
  /** Tags expand the search match surface — synonyms, related
   *  product/seller/buyer roles. */
  tags: string[];
  /** Short one-liner shown in the list view + fed to Claude. */
  summary: string;
  /** Article body — paragraphs joined by blank lines. */
  body: string;
};

export const HELP_ARTICLES: HelpArticle[] = [
  // ---- Buying ----
  {
    slug: "what-does-shipping-included-mean",
    title: "How does haat pricing work?",
    category: "buying",
    tags: ["pricing", "duties", "ddp", "customs", "shipping"],
    summary:
      "The price on the product is the item price. Shipping, duties, and taxes are itemised at checkout, so the total you approve is the total you pay.",
    body: `The price you see while browsing is the item's price — it stays the same from the listing to the product page to your cart.

At checkout we add and itemise the rest: shipping (starting from ₹250), plus any import duties and taxes your destination charges. You see the full delivered total, line by line, before you pay — and that total is final.

For supported destinations we ship DDP (Delivered Duty Paid): duties are collected in your checkout total and the carrier delivers to your door with nothing left to pay. Where we can't deliver duty-paid, the product page says so, and duties may be collected at delivery instead.`,
  },
  {
    slug: "how-do-i-track-my-order",
    title: "How do I track my order?",
    category: "buying",
    tags: ["tracking", "delivery", "status"],
    summary:
      "Sign in and open the order from your account, or use the tracking link in our shipping email.",
    body: `When the seller marks your package as shipped, we send a tracking email with the carrier name and tracking number.

You can also open the order any time from /account/orders to see the live timeline. Statuses progress: Placed → Packed → Shipped → In transit → Customs → Out for delivery → Delivered.

If a step looks stuck for more than 5 days, write to support — sometimes carriers go quiet during customs and we can nudge them.`,
  },
  {
    slug: "do-you-ship-to-my-country",
    title: "Do you ship to my country?",
    category: "buying",
    tags: ["countries", "international", "shipping"],
    summary:
      "haat ships to 75+ countries. The product page estimates your delivered total for your detected destination.",
    body: `Every product page shows an "Estimate your delivered total" breakdown for your destination — item, shipping, duties, and taxes. If we can't serve your country yet, the page says so clearly.

Most buyers in the US, UK, EU, UAE, Singapore, Canada, Australia, and Japan have full coverage. Some smaller markets (parts of West Africa, Central Asia) are restricted by carrier coverage. Reach out and we can usually arrange a quote.`,
  },
  {
    slug: "verified-seller-tier-explained",
    title: "What do the haat seller tiers mean?",
    category: "buying",
    tags: ["trust", "verified", "tier", "trade"],
    summary:
      "Sellers earn tiers — New, haat verified, Trade — based on order history and trust signals.",
    body: `Every seller carries one of three tiers, visible as a small badge near the product title:

• New — a recently joined seller, still building a track record.
• haat verified (sage) — five successful exports, identity verified, on-time delivery + low refund rate.
• Trade (indigo) — the export-ready tier. These sellers handle bulk B2B orders, accept LC / NET terms, and have been audited.

Tier badges are computed automatically every night based on real performance, not paid placement.`,
  },
  {
    slug: "gi-tag-explained",
    title: "What is a GI Tag?",
    category: "buying",
    tags: ["gi tag", "geographical indication", "authenticity"],
    summary:
      "GI Tag means the Indian government has certified the product's regional origin — Banarasi silk, Kashmir pashmina, etc.",
    body: `The brass GI stamp on a haat product means the Indian government registered that craft as a Geographical Indication. The seller is part of a producer cluster authorised to make it.

Examples: Kashmir Pashmina, Banarasi silk, Channapatna toys, Madhubani painting, Darjeeling tea. There are over 400 GI-certified Indian crafts; not every seller carries one.

When you see the brass mark, you can click it to verify the registration on the official GI Registry portal.`,
  },
  // ---- Selling ----
  {
    slug: "how-do-i-publish-my-first-listing",
    title: "How do I publish my first listing?",
    category: "selling",
    tags: ["onboarding", "publish", "first product"],
    summary:
      "Sign up, finish KYC, then the AI Listing Creator builds your first listing from a few photos.",
    body: `Open /seller/signup and walk through the 5-step KYC (account, business, identity, optional GST + IEC, bank). Most sellers finish in under 10 minutes.

Then click "Add product" from the dashboard. Upload 3-10 photos and describe the piece in your own words. Our AI Listing Creator writes a draft listing — title, description, HS code suggestion, search tags. Review, edit, hit publish. The whole flow takes under 5 minutes.`,
  },
  {
    slug: "what-is-export-readiness-score",
    title: "What is the Export Readiness Score (ERS)?",
    category: "selling",
    tags: ["ers", "export readiness", "score"],
    summary:
      "A 0-100 score that measures how export-ready a listing is — photos, HS code, dimensions, certifications.",
    body: `Each listing gets a 0-100 ERS based on completeness: title quality, description length, HS code presence, photo count, ship-to country list, GI tag, search tags, and a few other signals.

Higher ERS = better search ranking on haat + cleaner customs clearance internationally. Click the ERS pill on your listing to see the breakdown and what to fix.

Compliance items on your seller profile (LUT, AD Code, FEMA-ready bank) multiply your listings' displayed ERS — see /seller/compliance for details.`,
  },
  {
    slug: "how-do-payouts-work",
    title: "How do payouts work?",
    category: "selling",
    tags: ["payout", "bank", "razorpay", "inr"],
    summary:
      "Funds release from escrow 7 days after delivery, then batch-paid to your INR bank account.",
    body: `When a buyer pays, the money goes into haat-managed escrow. The carrier delivers the package and the 7-day buyer-confirm window runs.

On day 8, your bundle's funds release. Our daily payout batch (8 AM IST) sweeps released holds and credits each seller's INR bank account via RazorpayX. Most sellers see the credit by end of day.

Payout cycle by tier: New tier = T+10 days; haat verified = T+7; Trade = T+3. You see the schedule + history on /seller/payouts.`,
  },
  {
    slug: "what-is-a-listing-restricted",
    title: "Why is my listing held for review?",
    category: "selling",
    tags: ["restricted", "review", "moderation"],
    summary:
      "Some categories (antiques, brands, regulated goods) need a human approval before going live.",
    body: `Listings auto-publish unless our restricted-goods or counterfeit scanner flags them. Common reasons: antique-style descriptions (regulated), brand name in the title (counterfeit risk), wildlife or weapons keywords.

Held listings show "Under review" on your listings page and route to our compliance team. Usual turnaround: 24 hours on weekdays. We email you the outcome — approved + live, or rejected with the reason so you can edit and try again.`,
  },
  {
    slug: "how-do-i-add-gst-iec",
    title: "How do I add GST and IEC?",
    category: "selling",
    tags: ["gst", "iec", "compliance", "kyc"],
    summary:
      "Step 4 of seller signup. You can skip it at first but it caps your tier at New until you add them.",
    body: `Open /seller/signup/gst. Paste your 15-character GSTIN and we verify it against the GSTN database in real time. Same flow for your 10-digit IEC code from DGFT.

Without these, your account stays at the New tier — listings still publish but you can't take international orders above a low threshold and you won't qualify for haat verified.

If you don't have IEC yet, our compliance wizard at /seller/compliance has a step-by-step guide.`,
  },
  // ---- Payments ----
  {
    slug: "what-payment-methods-do-you-accept",
    title: "What payment methods can buyers use?",
    category: "payments",
    tags: ["payment", "card", "wallet", "razorpay", "stripe"],
    summary: "Card, Apple Pay, Google Pay, PayPal, and bank wire for orders above $10K.",
    body: `Standard checkout supports any major credit or debit card (Visa, Mastercard, Amex, JCB), Apple Pay, Google Pay, and PayPal. Currencies handled at checkout: USD, EUR, GBP, AED, CAD, AUD, SGD, JPY.

For B2B orders above $10,000 USD, we surface bank wire instructions on the contract page. The buyer wires from their bank, enters the UTR, and our team verifies the receipt — usually within a business day.

Letter of Credit (LC) is supported on contracts where the buyer's RFQ specified it.`,
  },
  {
    slug: "is-my-payment-secure",
    title: "Is my payment secure?",
    category: "payments",
    tags: ["security", "escrow", "pci"],
    summary: "Payments are PCI-DSS compliant and held in escrow until delivery is confirmed.",
    body: `Card data never touches our servers. We use Razorpay International and Stripe for card processing — both PCI-DSS Level 1 compliant.

Money stays in haat-managed escrow from the moment of payment until 7 days after the package is marked delivered. If something goes wrong, your refund comes from escrow, not from the seller's pocket.

For high-value B2B orders the same escrow flow applies up to $10K; above that, bank wire + verification with the seller's bank handles settlement.`,
  },
  {
    slug: "do-i-pay-customs-fees",
    title: "Will I be charged customs at delivery?",
    category: "payments",
    tags: ["customs", "duties", "ddp"],
    summary:
      "Usually not. For supported destinations duties are included in your checkout total; where they can't be, checkout tells you before you pay.",
    body: `For supported destinations haat ships DDP (Delivered Duty Paid): import duties, GST/VAT and customs handling are collected inside your checkout total and pre-paid on your behalf. The carrier delivers with nothing left to pay, and your order summary says so before you pay.

Not every route can be shipped duty-paid. Where a bundle in your basket can't be, checkout says "duties may apply at delivery" on that bundle instead of the duties-included note — so you know which of the two applies before you commit, never afterwards.

So: if your checkout said duties were included and a carrier still asks you for money, don't pay it. Write to support and we'll deal with the carrier. If your checkout flagged that duties may apply at delivery, a customs charge is legitimate and paying it releases your parcel.`,
  },
  // ---- Shipping ----
  {
    slug: "how-long-does-shipping-take",
    title: "How long does shipping usually take?",
    category: "shipping",
    tags: ["delivery", "speed", "eta"],
    summary:
      "3-7 business days for standard international; 1-3 for express. Production time adds on top for made-to-order items.",
    body: `Each listing shows an ETA window at checkout. Typical international shipping (DHL Express, FedEx International Priority): 3-7 business days from dispatch. Standard mail can take 10-14.

If the product is made-to-order (much of haat's textile catalogue), production time runs first — usually 7-14 days. The seller marks the order packed when the piece is ready, then the carrier ETA begins.

B2B bulk orders run on production milestones (raw materials → QC → shipped → customs → delivered), tracked on the contract page.`,
  },
  {
    slug: "which-carriers-do-you-use",
    title: "Which carriers handle haat shipments?",
    category: "shipping",
    tags: ["carrier", "dhl", "fedex"],
    summary:
      "DHL Express, FedEx International, India Post Speed Net, and Xindus aggregator — chosen automatically per destination.",
    body: `For international orders we usually route via DHL Express or FedEx International Priority — both pick up from the seller's premises, handle customs paperwork, and deliver door-to-door.

For lower-cost, longer-lead destinations, India Post Speed Net or our Xindus aggregator partner may be selected. The choice happens automatically based on your destination, the package's weight + dimensions, and which carrier offers DDP coverage there.

You always see the carrier name and tracking number in your shipped email and on the order page.`,
  },
  // ---- Returns ----
  {
    slug: "how-do-returns-work",
    title: "How do returns work?",
    category: "returns",
    tags: ["return", "refund", "smart returns"],
    summary:
      "Open the order page, click 'Issue with order', upload photos. Auto-routed by value: under $50 = auto refund, no return needed.",
    body: `From /account/orders, open the specific order and click "Issue with order". Pick a reason (damaged, wrong, not as described, never arrived) and upload 2+ photos.

Our Smart Returns router decides the path automatically:
• Under $50 buyer-currency value — Keep-It-Refund: automatic full refund in 3 business days, you don't ship anything back.
• $50-$500 — partial refund offer OR return to our regional hub.
• Above $500 — full return with seller-paid shipping when the defect is confirmed.

Refunds come from escrow, so the seller never has to chase you and you never have to chase the seller.`,
  },
  {
    slug: "what-if-my-package-never-arrives",
    title: "What if my package never arrives?",
    category: "returns",
    tags: ["lost", "missing", "tracking"],
    summary:
      "Open the order page and click 'Issue with order' → 'Never arrived'. We open a carrier investigation and refund from escrow if it can't be located.",
    body: `If your tracking has stopped progressing for more than 7 days, or shows delivered but you didn't receive anything, open the order and click "Issue with order" → "Never arrived".

We open a trace with the carrier (usually 48-72 hours to resolve). If the package is genuinely lost, we issue a full refund from escrow — you don't have to wait on the seller.

If it surfaces, we'll loop you in and you decide whether to keep the late package or refund.`,
  },
  // ---- B2B ----
  {
    slug: "how-do-i-submit-an-rfq",
    title: "How do I submit an RFQ?",
    category: "b2b",
    tags: ["rfq", "b2b", "trade"],
    summary:
      "Register a business account, then /b2b/rfq/new. Top 10 trade-tier sellers usually quote within 24 hours.",
    body: `Open /business/register, walk through the business signup, then submit your first RFQ from /b2b/rfq/new.

The form has four short sections: what you need, how much / by when, requirements (certifications, payment terms), destination. Our matcher picks 10 trade-tier sellers based on your category and ships-to country and emails them immediately.

Quotes start landing within hours. You compare them side-by-side, optionally counter-quote (one round), accept the winner. The contract auto-generates with your typed signature.`,
  },
  {
    slug: "how-does-the-one-dollar-sample-work",
    title: "How does the $1 sample work?",
    category: "b2b",
    tags: ["sample", "b2b", "dhl"],
    summary:
      "Trade-tier products carry a 'Request a sample' link. $1 USD, haat-subsidised DHL Express, 5 per business per 30 days.",
    body: `Every published product from a trade-tier seller carries a "Request a sample" button on its product page. Click it from your B2B-buyer account and pay $1 USD — haat covers DHL Express shipping.

You can request up to 5 samples per business per rolling 30-day window. The sample flows through the same fulfillment pipeline as a normal order; expect 3-7 business days.

A week after delivery we send a soft nudge with a one-click pre-filled RFQ in case you'd like to scale.`,
  },
  {
    slug: "what-payment-terms-can-i-use",
    title: "Which B2B payment terms can I negotiate?",
    category: "b2b",
    tags: ["payment terms", "lc", "net30", "split"],
    summary: "Letter of Credit, NET 30, NET 60, 30/70 split, 50/50 split — pick on the RFQ form.",
    body: `When you submit an RFQ, you select which payment terms you'll accept. Sellers see this and decide whether to quote.

Available terms:
• LC — bank-issued Letter of Credit, paid against shipping documents (UCP 600).
• NET 30 / NET 60 — full payment 30 or 60 days after shipment.
• 30/70 split — 30% on contract signing, 70% pre-shipment.
• 50/50 split — 50% / 50%, same trigger.

Smaller orders (under $10K) move through haat escrow even on these terms. Above $10K we surface direct bank wire instructions on your contract page.`,
  },
];

export function findArticleBySlug(slug: string): HelpArticle | null {
  return HELP_ARTICLES.find((a) => a.slug === slug) ?? null;
}

export function articlesInCategory(category: HelpCategory): HelpArticle[] {
  return HELP_ARTICLES.filter((a) => a.category === category);
}

/**
 * Keyword search — case-insensitive scan over title + summary + tags.
 * Returns articles sorted by match count (title hits weighted higher).
 */
export function searchArticles(query: string): HelpArticle[] {
  const q = query.trim().toLowerCase();
  if (q.length === 0) return [];
  const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length === 0) return [];

  const scored: Array<{ article: HelpArticle; score: number }> = [];
  for (const article of HELP_ARTICLES) {
    let score = 0;
    const title = article.title.toLowerCase();
    const summary = article.summary.toLowerCase();
    const tagBag = article.tags.join(" ").toLowerCase();
    for (const t of tokens) {
      if (title.includes(t)) score += 3;
      if (summary.includes(t)) score += 1;
      if (tagBag.includes(t)) score += 2;
    }
    if (score > 0) scored.push({ article, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.article);
}
