import type { Guide } from "./types";

/**
 * Seller-facing guides — exporting + selling globally from India. Written
 * to answer real search queries and, where it's honestly relevant, point to
 * the haat surface that does the work for the seller.
 *
 * Regulatory specifics (IEC, GST/LUT, HS codes, de-minimis) are correct as
 * general guidance but change over time — each such guide carries a "verify
 * with the official source" note rather than standing in for advice.
 */

const UPDATED = "2026-06-20";

export const SELLER_GUIDES: Guide[] = [
  {
    slug: "best-platforms-to-sell-globally-from-india",
    title: "Best platforms to sell globally from India (2026)",
    description:
      "A practical comparison of the best ways to sell internationally from India — global marketplaces, your own store, and export-first platforms — and how to choose.",
    audience: "sellers",
    category: "Selling",
    updatedAt: UPDATED,
    readMinutes: 8,
    intro:
      "If you make something in India and want to reach buyers abroad, the platform you choose decides how much of the hard part — shipping, duties, payments, trust — you carry yourself. Here's an honest map of the options in 2026 and who each one suits.",
    body: [
      { kind: "h2", text: "The three routes to global buyers" },
      {
        kind: "p",
        text: "Almost every option falls into one of three shapes. Each trades effort for control differently.",
      },
      {
        kind: "list",
        ordered: true,
        items: [
          "Horizontal marketplaces (Amazon Global, eBay, Etsy): huge reach, but you compete on price with the world and handle export logistics, returns, and duties yourself.",
          "Your own store (Shopify, WooCommerce): full control of brand and margin, but you build the traffic, trust, and cross-border plumbing from scratch.",
          "Export-first platforms (like haat): a curated marketplace where shipping, landed-cost/duties, payments, and verification are built in, so you list and ship while the platform carries the cross-border complexity.",
        ],
      },
      { kind: "h2", text: "What actually matters when you sell abroad" },
      {
        kind: "p",
        text: "Reach gets the attention, but four quieter things decide whether overseas orders are profitable: who calculates duties and taxes (and whether the buyer is surprised at delivery), who arranges international shipping, how you get paid across currencies, and whether buyers trust an unfamiliar seller from across the world.",
      },
      {
        kind: "p",
        text: "A general marketplace leaves most of these to you. An export-first platform is built around them. If you're a maker — not a logistics company — that difference is the whole game.",
      },
      { kind: "h2", text: "Where haat fits" },
      {
        kind: "p",
        text: "haat is a premium global marketplace for products made in India, built export-first. Every seller is verified, buyers see clear prices with shipping and duties itemised before payment (no nasty surprise at customs), and payment is held in escrow until delivery. If your craft is your strength and customs paperwork is not, that's the trade it's designed for. [Become a seller](/sell) or read [how to export handmade products from India](/guides/how-to-export-handmade-products-from-india).",
      },
      { kind: "h2", text: "How to choose" },
      {
        kind: "list",
        items: [
          "Selling commodity goods at scale and happy to run logistics? A horizontal marketplace's reach is hard to beat.",
          "Have an established brand and audience already? Your own store keeps the most margin.",
          "Make distinctive India-made pieces and want the cross-border parts handled? An export-first marketplace removes the friction that stops most makers from going global at all.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I sell on more than one platform at once?",
        a: "Yes. Many sellers list on a marketplace for reach and keep their own store for brand. Just keep stock and pricing in sync so you don't oversell.",
      },
      {
        q: "Do I need an Import Export Code (IEC) to sell globally from India?",
        a: "For most commercial exports, yes. See our guide on the [Import Export Code](/guides/iec-code-explained) for who needs one and how to get it.",
      },
      {
        q: "Who pays the import duty — me or the buyer?",
        a: "It depends on the platform. On a duties-inclusive (DDP) platform like haat, duties are computed and collected up front so the buyer pays nothing extra at delivery. On many marketplaces the buyer is billed by the courier on arrival.",
      },
    ],
    cta: {
      heading: "Sell your craft to 75+ countries",
      body: "haat handles verification, landed-cost, shipping, and escrow payments so you can focus on making. Listing is free.",
      href: "/sell",
      label: "Become a seller",
    },
    related: [
      "how-to-export-handmade-products-from-india",
      "international-shipping-guide-for-indian-sellers",
      "how-to-get-paid-by-international-buyers",
    ],
  },

  {
    slug: "how-to-export-handmade-products-from-india",
    title: "How to export handmade products from India: a step-by-step guide",
    description:
      "From registrations to packing and shipping — a clear, beginner-friendly walkthrough of exporting handmade and handicraft products from India.",
    audience: "sellers",
    category: "Exporting",
    updatedAt: UPDATED,
    readMinutes: 9,
    intro:
      "Exporting from India sounds heavier than it is. Strip away the jargon and it's a short sequence of registrations, the right paperwork per parcel, and a shipping partner. Here's the whole path for a small maker.",
    body: [
      { kind: "h2", text: "1. Get your registrations in order" },
      {
        kind: "list",
        ordered: true,
        items: [
          "PAN — you already need this; everything links to it.",
          "Import Export Code (IEC) from DGFT — a one-time, mostly free online registration required for most commercial exports.",
          "GST registration + a Letter of Undertaking (LUT) if you want to export without paying IGST up front (exports are zero-rated).",
          "A current (bank) account that can receive foreign remittance.",
        ],
      },
      { kind: "h2", text: "2. Classify and price your product" },
      {
        kind: "p",
        text: "Every product needs an [HS code](/guides/hs-codes-for-indian-exports) — the international tariff classification that tells customs what it is. You'll also want to [price for export](/guides/how-to-price-handmade-products-for-export) so that shipping and duties don't quietly eat your margin.",
      },
      { kind: "h2", text: "3. Prepare the parcel's paperwork" },
      {
        kind: "p",
        text: "A typical small export parcel travels with a commercial invoice, a packing list, and a shipping label/airway bill. Some destinations or crafts also want a certificate of origin or, for protected crafts, a GI certificate. See [documents required to export from India](/guides/documents-required-to-export-from-india).",
      },
      { kind: "h2", text: "4. Pack for a long, rough journey" },
      {
        kind: "p",
        text: "International parcels are handled far more than domestic ones. Pack to survive it — see [packing handicrafts for international shipping](/guides/international-shipping-guide-for-indian-sellers). Under-packing is the single most common cause of a refund.",
      },
      { kind: "h2", text: "5. Ship and get paid" },
      {
        kind: "p",
        text: "Choose a courier or an export-logistics partner, hand over the parcel with its documents, and track it to the buyer. For the money side — currencies, proof of export, and fees — read [how to get paid by international buyers](/guides/how-to-get-paid-by-international-buyers).",
      },
      {
        kind: "note",
        text: "Registrations and tax rules change. Treat this as a map, not advice — confirm specifics on the official DGFT and GST portals before you file.",
      },
    ],
    faqs: [
      {
        q: "Do I need a company to export, or can I do it as an individual?",
        a: "A sole proprietorship is enough to get an IEC and export. You don't need a private limited company to start.",
      },
      {
        q: "What's the easiest way to start if I've never exported?",
        a: "List on an export-first marketplace that handles shipping, duties, and payments for you, so your first international orders don't require you to assemble the whole stack alone.",
      },
      {
        q: "How long does an IEC take?",
        a: "The online application on the DGFT portal is usually issued within a few working days once your PAN and bank details are verified.",
      },
    ],
    cta: {
      heading: "Skip the cross-border plumbing",
      body: "On haat, landed-cost, shipping, and payments are built in — you list verified, made-in-India pieces and ship the order.",
      href: "/sell",
      label: "Start selling on haat",
    },
    related: [
      "documents-required-to-export-from-india",
      "iec-code-explained",
      "hs-codes-for-indian-exports",
    ],
  },

  {
    slug: "how-to-sell-internationally-from-india",
    title: "How to start selling internationally from India",
    description:
      "New to cross-border selling? A simple plan to take your first international order from India — what to set up, what to price in, and how to build trust with overseas buyers.",
    audience: "sellers",
    category: "Selling",
    updatedAt: UPDATED,
    readMinutes: 7,
    intro:
      "The hardest part of selling internationally is the first order. Once one parcel reaches a buyer abroad and the money lands, the rest is repetition. Here's a low-risk way to get there.",
    body: [
      { kind: "h2", text: "Start with one product and one promise" },
      {
        kind: "p",
        text: "Don't migrate your whole catalogue on day one. Pick the product you're proudest of, photograph it well (see [how to photograph products for selling online](/guides/how-to-photograph-products-for-selling-online)), and write a description a stranger across the world would trust.",
      },
      { kind: "h2", text: "Price in the true cost of distance" },
      {
        kind: "p",
        text: "International shipping and duties are real costs. Either build them into your price or sell somewhere that shows buyers the full delivered total before payment. A buyer who is surprised by a customs bill at their door rarely buys again.",
      },
      { kind: "h2", text: "Earn trust you haven't met in person" },
      {
        kind: "list",
        items: [
          "Show the maker and the place — buyers abroad are buying a story as much as an object.",
          "Be specific: materials, dimensions, care, lead time. Specificity reads as honesty.",
          "Offer a clear returns and delivery promise, and keep it.",
        ],
      },
      { kind: "h2", text: "Let a platform carry what you can't yet" },
      {
        kind: "p",
        text: "Verification, currency conversion, duty calculation, and escrow are hard to build alone and exactly what an export-first marketplace exists to provide. haat verifies every seller and shows buyers the full delivered total before they pay, which shortens the trust gap for a name they've never seen. [See how it works](/sell).",
      },
    ],
    faqs: [
      {
        q: "Which countries should I sell to first?",
        a: "Start where demand for India-made goods is strongest and shipping is well-served — the US, UK, UAE, Canada, Australia, Singapore, and the EU are common first markets.",
      },
      {
        q: "Do I need to speak the buyer's language?",
        a: "English is enough for most first markets. Clear, specific English descriptions matter more than translation at the start.",
      },
      {
        q: "How do I handle returns from abroad?",
        a: "Decide your policy before you list. Many makers offer replacement or refund rather than paying for an expensive international return; a platform with a returns flow can route this for you.",
      },
    ],
    cta: {
      heading: "Your first international order, simplified",
      body: "List free on haat and reach verified demand in 75+ countries, with shipping and payments handled.",
      href: "/sell",
      label: "Become a seller",
    },
    related: [
      "best-platforms-to-sell-globally-from-india",
      "how-to-price-handmade-products-for-export",
      "how-to-photograph-products-for-selling-online",
    ],
  },

  {
    slug: "documents-required-to-export-from-india",
    title: "Documents required to export from India (small-parcel checklist)",
    description:
      "The paperwork that travels with an export parcel from India — commercial invoice, packing list, shipping bill, and when you also need a certificate of origin or GI certificate.",
    audience: "sellers",
    category: "Exporting",
    updatedAt: UPDATED,
    readMinutes: 6,
    intro:
      "Export documents exist to answer two questions for customs: what is this, and what is it worth? Get those right and most parcels clear smoothly. Here's the short list for a small maker shipping by courier.",
    body: [
      { kind: "h2", text: "The core documents" },
      {
        kind: "list",
        items: [
          "Commercial invoice — what's inside, quantity, value, currency, buyer and seller details, and the HS code. This is the document customs reads first.",
          "Packing list — the physical breakdown (boxes, weights, dimensions). Often combined with the invoice for small parcels.",
          "Airway bill / shipping label — issued by your courier; the tracking and routing document.",
          "Shipping bill — the customs export declaration; for courier exports the courier usually files this for you.",
        ],
      },
      { kind: "h2", text: "Sometimes also needed" },
      {
        kind: "list",
        items: [
          "Certificate of origin — proves the goods were made in India; some buyers or countries' tariff preferences require it.",
          "GI certificate — for a [Geographically Indicated](/guides/what-is-a-gi-tag) craft, evidence of the registered appellation.",
          "Product-specific certificates — e.g. for food, leather, or items with restricted materials.",
        ],
      },
      { kind: "h2", text: "Get the invoice value right" },
      {
        kind: "p",
        text: "Declare the true transaction value. Under-declaring to reduce the buyer's duty is illegal and risks seizure; over-declaring inflates the duty they pay. Honest values keep parcels — and your record — clean.",
      },
      {
        kind: "note",
        text: "Requirements vary by destination and product. Confirm against the official Indian Customs (CBIC) and your courier's checklist before shipping.",
      },
    ],
    faqs: [
      {
        q: "Do I file the shipping bill myself?",
        a: "For courier and postal exports the carrier typically files the customs declaration on your behalf. For larger consignments through a forwarder, your customs broker handles it.",
      },
      {
        q: "What HS code do I put on the invoice?",
        a: "The one that classifies your product. See our guide to [HS codes for Indian exports](/guides/hs-codes-for-indian-exports) for how to find yours.",
      },
    ],
    cta: {
      heading: "Let the paperwork ride along",
      body: "On haat, the invoice, customs values, and shipping documents are generated as part of fulfilling each order.",
      href: "/sell",
      label: "Sell on haat",
    },
    related: [
      "how-to-export-handmade-products-from-india",
      "hs-codes-for-indian-exports",
      "iec-code-explained",
    ],
  },

  {
    slug: "iec-code-explained",
    title: "What is an Import Export Code (IEC), and do you need one?",
    description:
      "The IEC explained for first-time exporters — what it is, who needs it, what it costs, and how to apply on the DGFT portal.",
    audience: "sellers",
    category: "Exporting",
    updatedAt: UPDATED,
    readMinutes: 5,
    intro:
      "The Import Export Code is the single registration that unlocks commercial export from India. It's a one-time, mostly free online step — and most marketplaces and couriers will ask for it.",
    body: [
      { kind: "h2", text: "What it is" },
      {
        kind: "p",
        text: "The IEC is a 10-digit code issued by the Directorate General of Foreign Trade (DGFT). It's now linked to your PAN, so it effectively travels with your business identity. You apply once; there's no annual renewal beyond a periodic confirmation.",
      },
      { kind: "h2", text: "Who needs it" },
      {
        kind: "p",
        text: "Most businesses exporting goods commercially from India need an IEC. There are narrow exemptions (for example, certain personal or very low-value postal shipments), but if you're selling to buyers abroad and a marketplace or courier asks for it, you need one.",
      },
      { kind: "h2", text: "How to apply" },
      {
        kind: "list",
        ordered: true,
        items: [
          "Go to the DGFT online portal and register with your PAN.",
          "Fill the IEC application with your business and bank details.",
          "Pay the small statutory fee and submit; the code is usually issued within a few working days.",
        ],
      },
      {
        kind: "note",
        text: "Apply only on the official DGFT portal (dgft.gov.in). Third-party agents charge a premium for a form you can complete yourself.",
      },
    ],
    faqs: [
      {
        q: "Is the IEC free?",
        a: "The government fee is nominal. Treat any large 'IEC processing' charge from an agent as optional — the application is self-serviceable online.",
      },
      {
        q: "Can a sole proprietor get an IEC?",
        a: "Yes. You don't need a company structure; a proprietorship with a PAN and a current account is enough.",
      },
      {
        q: "Do I need an IEC to sell on haat?",
        a: "You'll need it to ship commercial exports. haat verifies sellers and can guide you through getting export-ready before your listings go live.",
      },
    ],
    cta: {
      heading: "Get export-ready with haat",
      body: "We verify every seller and help you cross the export-readiness line, then handle the cross-border logistics.",
      href: "/sell/compliance",
      label: "Seller compliance help",
    },
    related: [
      "how-to-export-handmade-products-from-india",
      "documents-required-to-export-from-india",
      "gst-on-exports-for-small-sellers",
    ],
  },

  {
    slug: "hs-codes-for-indian-exports",
    title: "HS codes for Indian exports: what they are and how to find yours",
    description:
      "A plain-English guide to Harmonized System (HS) codes — why every export needs one, how the digits work, and how to find the right code for handmade Indian products.",
    audience: "sellers",
    category: "Exporting",
    updatedAt: UPDATED,
    readMinutes: 6,
    intro:
      "An HS code is how the world's customs systems agree on what your product is. Get it right and duties are calculated correctly; get it wrong and parcels get held. Here's how to find yours.",
    body: [
      { kind: "h2", text: "How the code is built" },
      {
        kind: "p",
        text: "The Harmonized System is an international standard. The first six digits are the same worldwide; India adds two more for its own tariff schedule (the ITC-HS, eight digits). The first two digits are the chapter (the broad category), and it narrows from there.",
      },
      { kind: "h2", text: "Why it matters for you" },
      {
        kind: "list",
        items: [
          "It sets the import duty the destination country charges your buyer.",
          "It appears on your commercial invoice and customs declaration.",
          "A wrong code can mean an overcharge to the buyer, a held parcel, or a compliance flag.",
        ],
      },
      { kind: "h2", text: "Finding the right code for a craft" },
      {
        kind: "p",
        text: "Search the ITC-HS schedule by what the item is made of and what it does. A silk scarf, a ceramic bowl, a brass figurine, and a leather bag each sit in different chapters. When two codes seem to fit, pick the one that most specifically describes the article.",
      },
      {
        kind: "note",
        text: "If you're unsure, your courier or customs broker can confirm the code. On a managed marketplace, classification is part of listing the product.",
      },
    ],
    faqs: [
      {
        q: "Do I use the 6-digit or 8-digit code?",
        a: "Use India's 8-digit ITC-HS code on Indian export documents. The first six digits are what the destination country reads for its tariff.",
      },
      {
        q: "What if my product is made of several materials?",
        a: "Classification usually follows the material or component that gives the item its essential character. When in doubt, confirm with a broker.",
      },
    ],
    cta: {
      heading: "Classification, handled",
      body: "haat helps classify your listings so duties quote correctly for every destination — no tariff-schedule spelunking.",
      href: "/sell",
      label: "Sell on haat",
    },
    related: [
      "documents-required-to-export-from-india",
      "how-to-export-handmade-products-from-india",
      "understanding-import-duties-buying-from-india",
    ],
  },

  {
    slug: "international-shipping-guide-for-indian-sellers",
    title: "International shipping from India: a seller's guide",
    description:
      "How to ship products internationally from India — couriers vs. postal, DDP vs. DDU, packing for the journey, and keeping shipping costs from eating your margin.",
    audience: "sellers",
    category: "Shipping",
    updatedAt: UPDATED,
    readMinutes: 8,
    intro:
      "Cross-border shipping is where many first-time exporters lose money — to under-pricing, under-packing, or surprise duties at the buyer's door. Here's how to ship well from India.",
    body: [
      { kind: "h2", text: "Your shipping options" },
      {
        kind: "list",
        items: [
          "Postal (India Post / Speed Post): cheapest, slowest, light on tracking — fine for low-value, non-urgent parcels.",
          "Express couriers (DHL, FedEx, Aramex): fast, fully tracked, more expensive — the default for valuable handmade goods.",
          "Export-logistics aggregators: negotiated rates plus paperwork support, often the best balance for small sellers.",
        ],
      },
      { kind: "h2", text: "DDP vs. DDU — who pays the duty" },
      {
        kind: "p",
        text: "DDU/DAP (delivered duty unpaid) means the buyer is billed for duty by the courier on arrival — a common cause of refused parcels and angry reviews. DDP (delivered duty paid) means duty is calculated and collected up front, so the buyer pays nothing extra. All-inclusive pricing is a real competitive advantage abroad.",
      },
      { kind: "h2", text: "Packing handmade goods to survive the trip" },
      {
        kind: "list",
        items: [
          "Double-box fragile ceramics and glass with 5cm of cushioning on every side.",
          "Wrap textiles in tissue and a waterproof inner layer; parcels get wet.",
          "Immobilise the item so it can't shift — movement, not impact, breaks most pieces.",
          "Seal with reinforced tape and label clearly, including the HS code and country of origin.",
        ],
      },
      { kind: "h2", text: "Keeping shipping from eating your margin" },
      {
        kind: "p",
        text: "Weigh and measure every product (volumetric weight often beats actual weight on price), and either build shipping into your price or sell where the buyer sees a true landed cost. Guessing shipping is how makers accidentally sell at a loss.",
      },
    ],
    faqs: [
      {
        q: "What's volumetric weight?",
        a: "Couriers charge on whichever is greater: actual weight or volumetric weight (length × width × height ÷ a divisor). Bulky-but-light parcels are priced on size, so pack compactly.",
      },
      {
        q: "Should I offer free shipping?",
        a: "'Free' shipping just means it's built into the price. That can convert better, but only if your margin absorbs it. Be deliberate, not reflexive.",
      },
      {
        q: "How do I avoid duty surprises for my buyer?",
        a: "Sell on a DDP basis where duties are computed and collected up front. haat itemises duties in the buyer's checkout total for exactly this reason.",
      },
    ],
    cta: {
      heading: "Shipping + duties, done for you",
      body: "haat computes landed cost per destination and arranges fulfilment, so your buyer sees one honest price.",
      href: "/sell",
      label: "Sell on haat",
    },
    related: [
      "how-to-price-handmade-products-for-export",
      "documents-required-to-export-from-india",
      "understanding-import-duties-buying-from-india",
    ],
  },

  {
    slug: "how-to-price-handmade-products-for-export",
    title: "How to price handmade products for export from India",
    description:
      "A pricing framework for exporting handmade goods — cover materials, time, shipping, duties, and fees without underselling your craft to overseas buyers.",
    audience: "sellers",
    category: "Selling",
    updatedAt: UPDATED,
    readMinutes: 7,
    intro:
      "Export pricing isn't your domestic price plus postage. Distance, duties, currency, and platform fees all sit between you and the money. Price for the whole journey and you keep your margin; ignore one and it quietly disappears.",
    body: [
      { kind: "h2", text: "Build the price from the bottom up" },
      {
        kind: "list",
        ordered: true,
        items: [
          "Materials and consumables per piece.",
          "Your time, paid at a rate you'd accept — makers chronically undercount this.",
          "A share of fixed costs (tools, workspace, photography).",
          "International shipping and packing for that product's weight and size.",
          "Duties and taxes if you sell on a duties-inclusive (DDP) basis.",
          "Platform and payment fees.",
          "Your profit margin on top — not the leftover.",
        ],
      },
      { kind: "h2", text: "Think in the buyer's currency" },
      {
        kind: "p",
        text: "A price that feels high in rupees can read as fair value abroad — and vice versa. Handmade, India-origin pieces compete on story and quality, not on being the cheapest. Don't anchor to a race to the bottom you can't win.",
      },
      { kind: "h2", text: "Decide who absorbs shipping and duty" },
      {
        kind: "p",
        text: "What overseas buyers hate is a surprise at the door. haat shows your item price and itemises shipping and duty before the buyer pays, so the delivered total is agreed up front. See [the shipping guide](/guides/international-shipping-guide-for-indian-sellers) for DDP.",
      },
      {
        kind: "note",
        text: "Re-check your prices when exchange rates move materially. A sheet that's months stale can sell you at a loss.",
      },
    ],
    faqs: [
      {
        q: "Should I match competitors' prices?",
        a: "Use them as a reference, not a rule. If your piece is better made or carries a verified origin, price for that — buyers of handmade goods are not only shopping on price.",
      },
      {
        q: "How do I handle currency conversion?",
        a: "Sell in the buyer's currency where you can, using a current FX rate with a small buffer for volatility. A platform that displays localised prices does this for you.",
      },
    ],
    cta: {
      heading: "Price once, sell everywhere",
      body: "haat shows each buyer your price in their currency, with shipping and duties itemised on top at checkout — so your margin is protected.",
      href: "/sell",
      label: "Sell on haat",
    },
    related: [
      "international-shipping-guide-for-indian-sellers",
      "how-to-get-paid-by-international-buyers",
      "best-platforms-to-sell-globally-from-india",
    ],
  },

  {
    slug: "gst-on-exports-for-small-sellers",
    title: "GST on exports for small Indian sellers (zero-rated, LUT)",
    description:
      "How GST works when you export from India — why exports are zero-rated, what a Letter of Undertaking (LUT) does, and the simple path for small sellers.",
    audience: "sellers",
    category: "Exporting",
    updatedAt: UPDATED,
    readMinutes: 6,
    intro:
      "Good news for exporters: under GST, exports are zero-rated — you generally don't charge GST to your overseas buyer. The detail that trips people up is how to do that without locking up cash, and that's what the LUT is for.",
    body: [
      { kind: "h2", text: "What 'zero-rated' means" },
      {
        kind: "p",
        text: "Exports are treated as zero-rated supplies: the outward sale carries no GST, and you can still claim back the GST you paid on inputs. The effect is that GST doesn't add to your export price.",
      },
      { kind: "h2", text: "Two ways to export under GST" },
      {
        kind: "list",
        ordered: true,
        items: [
          "Export under a Letter of Undertaking (LUT): file the LUT once for the year and export without paying IGST up front — the simplest path for most small sellers.",
          "Pay IGST and claim a refund: you charge and pay IGST, then reclaim it. It works, but it parks your cash with the government until the refund clears.",
        ],
      },
      { kind: "h2", text: "The practical path for a small maker" },
      {
        kind: "p",
        text: "If your turnover means GST registration makes sense, register, file an LUT, and export without IGST. Keep your export proofs (shipping bill, FIRC/BRC) so input-credit refunds and records line up cleanly.",
      },
      {
        kind: "note",
        text: "Thresholds and procedures change and depend on your situation. Confirm with the GST portal or a practitioner — this is orientation, not tax advice.",
      },
    ],
    faqs: [
      {
        q: "Do I charge GST to an overseas buyer?",
        a: "No. Exports are zero-rated, so you don't add GST to the buyer's price. Under an LUT you also don't pay IGST up front.",
      },
      {
        q: "Do I have to register for GST to export?",
        a: "Not always, but registration lets you file an LUT and reclaim input GST, which usually benefits an exporting business. Check your turnover and product against current rules.",
      },
    ],
    cta: {
      heading: "Stay compliant while you scale",
      body: "haat's seller compliance resources help you get registrations and proofs right before your first export ships.",
      href: "/sell/compliance",
      label: "Compliance help",
    },
    related: [
      "iec-code-explained",
      "documents-required-to-export-from-india",
      "how-to-get-paid-by-international-buyers",
    ],
  },

  {
    slug: "how-to-photograph-products-for-selling-online",
    title: "How to photograph handmade products for selling online",
    description:
      "Practical product photography for makers — light, background, angles, and detail shots that make handmade Indian goods sell to buyers who can't touch them.",
    audience: "sellers",
    category: "Selling",
    updatedAt: UPDATED,
    readMinutes: 6,
    intro:
      "Online, your photo is the product. A buyer across the world decides in seconds based on an image — and handmade goods live or die on whether the craft reads through the screen. You don't need a studio; you need light and discipline.",
    body: [
      { kind: "h2", text: "Light beats gear" },
      {
        kind: "p",
        text: "Soft, indirect daylight near a window will out-photograph an expensive lens under bad light. Avoid harsh direct sun and mixed indoor bulbs that tint colours. Shoot at the same time of day for a consistent catalogue.",
      },
      { kind: "h2", text: "Keep the background out of the way" },
      {
        kind: "p",
        text: "A clean, neutral background (bone, off-white, pale stone) lets the object speak. Reserve styled, in-context shots for one or two images — the first photo should be the product, clearly.",
      },
      { kind: "h2", text: "Shoot the set every buyer wants" },
      {
        kind: "list",
        items: [
          "A clean hero shot, the whole product, sharp.",
          "A detail shot of the craft — the weave, the glaze, the join.",
          "A scale shot (in hand, or beside a known object) so size is honest.",
          "Any flaw or variation, shown plainly — handmade means unique, and buyers respect honesty.",
        ],
      },
      { kind: "h2", text: "Be true to colour" },
      {
        kind: "p",
        text: "The fastest route to a return is a colour the buyer didn't expect. Photograph and lightly edit to match the real object; don't oversaturate. If a dye varies batch to batch, say so.",
      },
    ],
    faqs: [
      {
        q: "Can I shoot on a phone?",
        a: "Yes. A recent phone in good light, held steady (a cheap tripod helps), is more than enough for a professional catalogue.",
      },
      {
        q: "How many photos per product?",
        a: "Aim for four to six: hero, detail, scale, and a context or alternate angle. Enough to remove doubt, not so many they bury the best shot.",
      },
    ],
    cta: {
      heading: "Listings that do the selling",
      body: "haat's listing tools turn good photos and a sentence into an export-ready listing, fast.",
      href: "/sell",
      label: "Sell on haat",
    },
    related: [
      "how-to-sell-internationally-from-india",
      "how-to-price-handmade-products-for-export",
      "best-platforms-to-sell-globally-from-india",
    ],
  },

  {
    slug: "what-is-a-gi-tag",
    title: "GI tags explained for artisans: claiming a Geographical Indication",
    description:
      "What a Geographical Indication (GI) is, which Indian crafts qualify, and what a GI tag means for an artisan selling to the world.",
    audience: "sellers",
    category: "Craft & trust",
    updatedAt: UPDATED,
    readMinutes: 6,
    intro:
      "A Geographical Indication ties a craft to the place that has always made it — Banarasi to Varanasi, Pashmina to Kashmir, blue pottery to Jaipur. For an artisan in that tradition, a GI is both protection and proof.",
    body: [
      { kind: "h2", text: "What a GI actually protects" },
      {
        kind: "p",
        text: "A GI is a legal recognition that a product's quality or reputation is essentially due to its geographic origin. It protects the name of the craft for the genuine producers of that region, so a power-loom copy made elsewhere can't honestly call itself the real thing.",
      },
      { kind: "h2", text: "Who can use a GI" },
      {
        kind: "p",
        text: "A GI isn't owned by one person — it belongs to the registered producers of the region, usually represented by an association or board. If you make the craft in its home region by the recognised method, you can typically be recognised as an authorised user.",
      },
      { kind: "h2", text: "Why it's worth claiming" },
      {
        kind: "list",
        items: [
          "It distinguishes your genuine work from mass-market imitations.",
          "It commands trust — and often a premium — with discerning buyers abroad.",
          "It protects the livelihood of a whole community of makers, not just yours.",
        ],
      },
      {
        kind: "note",
        text: "On haat, a GI claim is verified against India's official GI registry before the brass GI mark appears beside a price — the mark is the registry's authority, not ours.",
      },
    ],
    faqs: [
      {
        q: "How do I prove my product is GI-tagged?",
        a: "Through your authorised-user status under the registered GI for your craft and region. Marketplaces that show a GI mark should verify this against the official registry.",
      },
      {
        q: "Does a GI raise my price?",
        a: "It can. Buyers who value authenticity often pay more for a verified GI piece than for an unmarked equivalent, because the mark removes doubt.",
      },
    ],
    cta: {
      heading: "Let verified origin do the talking",
      body: "haat verifies GI claims against the official registry, so your genuine craft stands apart from the copies.",
      href: "/collections/gi-treasures",
      label: "See GI Treasures",
    },
    related: [
      "what-does-gi-tag-mean-for-buyers",
      "how-to-identify-authentic-indian-handicrafts",
      "best-platforms-to-sell-globally-from-india",
    ],
  },

  {
    slug: "how-to-get-paid-by-international-buyers",
    title: "How to get paid by international buyers from India",
    description:
      "Payment methods, currency conversion, fees, and export proof (FIRC/eBRC) — how money actually reaches an Indian seller from buyers abroad.",
    audience: "sellers",
    category: "Getting paid",
    updatedAt: UPDATED,
    readMinutes: 7,
    intro:
      "An overseas sale isn't done until the money lands in your account in rupees, cleanly and with the proof the bank wants. Here's how cross-border payment works for a small Indian exporter.",
    body: [
      { kind: "h2", text: "How buyers pay" },
      {
        kind: "list",
        items: [
          "Cards and wallets via a payment gateway — the buyer pays in their currency; you receive a settlement.",
          "PayPal and similar — convenient globally, with their own fee and FX spread.",
          "Bank wire (SWIFT) — common for larger or wholesale orders.",
        ],
      },
      { kind: "h2", text: "Currency conversion and fees" },
      {
        kind: "p",
        text: "Every method has a conversion rate and a fee. The buyer's currency becomes rupees somewhere along the chain, and the spread plus gateway fee is a real cost. Build it into your [export price](/guides/how-to-price-handmade-products-for-export) rather than discovering it in the payout.",
      },
      { kind: "h2", text: "Proof of export your bank wants" },
      {
        kind: "p",
        text: "For export remittances, banks issue a FIRC (Foreign Inward Remittance Certificate) or you generate an eBRC (electronic Bank Realisation Certificate). These tie the money received to the goods exported and matter for GST input-credit claims and clean records. Keep them with each order.",
      },
      { kind: "h2", text: "Escrow and buyer trust" },
      {
        kind: "p",
        text: "Buyers are wary of paying an unknown overseas seller up front. Escrow — where the platform holds payment until delivery is confirmed — protects both sides and converts hesitant first-time buyers. haat holds payment in escrow until the buyer confirms the piece arrived.",
      },
    ],
    faqs: [
      {
        q: "What's the cheapest way to receive international payments?",
        a: "It depends on order size. Gateways suit small card payments; wires suit larger orders. Compare the all-in cost (FX spread + fee), not just the headline rate.",
      },
      {
        q: "Do I need export proof for every order?",
        a: "Keeping FIRC/eBRC records per export is good practice and supports GST input-credit refunds and audits. A managed platform can surface these for you.",
      },
    ],
    cta: {
      heading: "Get paid, safely",
      body: "On haat, buyers pay in their currency and funds sit in escrow until delivery — then settle to you.",
      href: "/sell",
      label: "Sell on haat",
    },
    related: [
      "how-to-price-handmade-products-for-export",
      "gst-on-exports-for-small-sellers",
      "best-platforms-to-sell-globally-from-india",
    ],
  },
];
