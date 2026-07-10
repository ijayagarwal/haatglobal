import type { Guide } from "./types";

/**
 * Buyer-facing guides — buying authentic India-made goods from abroad.
 * Answer the questions a thoughtful overseas buyer searches for, and point
 * to the place on haat where they can act on the answer.
 */

const UPDATED = "2026-06-20";

export const BUYER_GUIDES: Guide[] = [
  {
    slug: "where-to-buy-authentic-indian-handicrafts-online",
    title: "Where to buy authentic Indian handicrafts online",
    description:
      "How to find genuine, ethically made Indian handicrafts online from anywhere in the world — what to look for, what to avoid, and how to know a piece is the real thing.",
    audience: "buyers",
    category: "Buying",
    updatedAt: UPDATED,
    readMinutes: 6,
    intro:
      "India makes some of the world's finest handmade goods — but online, genuine craft sits beside mass-produced imitation. Here's how to buy the real thing from abroad, and pay a fair price for it.",
    body: [
      { kind: "h2", text: "Know what 'authentic' means" },
      {
        kind: "p",
        text: "Authentic usually means three things together: made by hand in the tradition it claims, made by the people of that craft's region, and sold so the maker is actually paid. A cheap 'handmade' piece from an anonymous listing rarely satisfies all three.",
      },
      { kind: "h2", text: "Signals of a genuine piece" },
      {
        kind: "list",
        items: [
          "A named maker and a place — not just a brand name.",
          "Specific materials and method, and honest notes on natural variation.",
          "A verified Geographical Indication (GI) mark where the craft has one — see [what a GI tag means for buyers](/guides/what-does-gi-tag-mean-for-buyers).",
          "A clear, honest price with shipping and duties itemised before you pay, so the maker isn't being squeezed to hit a headline number.",
        ],
      },
      { kind: "h2", text: "Buy where origin is verified" },
      {
        kind: "p",
        text: "The surest route is a marketplace that verifies its sellers and the origin of what they sell. haat lists only verified makers in India, shows clear prices with the full delivered total itemised before payment, and verifies GI claims against the official registry. [Browse by craft](/c) or explore [the curated collections](/collections).",
      },
    ],
    faqs: [
      {
        q: "How do I avoid mass-produced fakes?",
        a: "Look for a named maker, specific craft detail, and a verified GI mark where one applies. Anonymous listings with stock photos and rock-bottom prices are the warning sign.",
      },
      {
        q: "Will I be charged extra at delivery?",
        a: "On haat your checkout total itemises shipping and import duties up front — for DDP destinations the parcel arrives with nothing extra to pay.",
      },
      {
        q: "Is buying direct better for the maker?",
        a: "Buying where the maker is verified and paid fairly is what matters. A platform that handles trust and logistics often gets more makers paid than buying blind ever could.",
      },
    ],
    cta: {
      heading: "Browse verified makers",
      body: "Every piece on haat comes from a verified maker in India, priced clearly. Explore the catalogue.",
      href: "/c",
      label: "Browse haat",
    },
    related: [
      "how-to-identify-authentic-indian-handicrafts",
      "what-does-gi-tag-mean-for-buyers",
      "indian-crafts-by-region",
    ],
  },

  {
    slug: "how-to-identify-authentic-indian-handicrafts",
    title: "How to identify authentic Indian handicrafts",
    description:
      "Practical tells for spotting genuine handmade Indian crafts vs. machine-made copies — from weave and glaze to GI marks and honest seller detail.",
    audience: "buyers",
    category: "Buying",
    updatedAt: UPDATED,
    readMinutes: 6,
    intro:
      "Handmade and machine-made can look alike in a thumbnail. Up close — and in how a piece is described — the difference is clear. Here's what to look for before you buy.",
    body: [
      { kind: "h2", text: "Look for the marks of the hand" },
      {
        kind: "list",
        items: [
          "Small variations: no two handmade pieces are identical. Perfect uniformity often means a machine.",
          "Weave and knot: in textiles, an irregular reverse side and visible hand-knotting are good signs.",
          "Glaze and form: in pottery, slight asymmetry and pooled glaze read as handmade.",
          "Finish: hand tool marks, hand-rolled hems, and hand-set joins all tell.",
        ],
      },
      { kind: "h2", text: "Read the listing like a sceptic" },
      {
        kind: "p",
        text: "Genuine sellers are specific: the material, the region, the technique, the time it took, how it will vary. Vague copy, stock imagery, and impossibly low prices point the other way.",
      },
      { kind: "h2", text: "Trust verified origin over claims" },
      {
        kind: "p",
        text: "Anyone can type 'authentic'. A [verified GI mark](/guides/what-does-gi-tag-mean-for-buyers) or a marketplace that verifies its makers turns a claim into something checkable. That's the difference between hoping and knowing.",
      },
    ],
    faqs: [
      {
        q: "Are small flaws a bad sign?",
        a: "Usually the opposite. Minor, natural variation is the signature of handwork. What you want to avoid is damage — not character.",
      },
      {
        q: "Does a higher price guarantee authenticity?",
        a: "No. Price alone proves nothing. Verified origin, a named maker, and specific craft detail are the real signals.",
      },
    ],
    cta: {
      heading: "Shop pieces you can trust",
      body: "haat verifies every maker and every GI claim, so authenticity isn't something you have to take on faith.",
      href: "/collections/gi-treasures",
      label: "See GI Treasures",
    },
    related: [
      "where-to-buy-authentic-indian-handicrafts-online",
      "what-does-gi-tag-mean-for-buyers",
      "guide-to-indian-handwoven-textiles",
    ],
  },

  {
    slug: "guide-to-indian-handwoven-textiles",
    title: "A guide to Indian handwoven textiles",
    description:
      "Banarasi, Pashmina, Kanjivaram, Chanderi, Ikat and more — a beginner's guide to India's handwoven textiles, where they come from, and how to buy them well.",
    audience: "buyers",
    category: "Craft guides",
    updatedAt: UPDATED,
    readMinutes: 8,
    intro:
      "India's handloom traditions are a map of the country in cloth — each region with its fibre, its technique, and its signature. Here's an orientation to the most loved, and what makes each genuine.",
    body: [
      { kind: "h2", text: "Silks of the weaving cities" },
      {
        kind: "list",
        items: [
          "Banarasi (Varanasi): opulent silk brocade with gold and silver zari, woven for weddings and heirlooms.",
          "Kanjivaram (Tamil Nadu): heavy, lustrous silk with contrast borders and temple motifs.",
          "Chanderi (Madhya Pradesh): sheer, lightweight silk-cotton with a soft glow.",
        ],
      },
      { kind: "h2", text: "Wool from the mountains" },
      {
        kind: "p",
        text: "Pashmina from Kashmir is spun from the fine undercoat of the Changthangi goat and woven (and often hand-embroidered) into shawls of remarkable warmth and lightness. Genuine Pashmina is rare, slow, and priced accordingly — a key reason to buy verified.",
      },
      { kind: "h2", text: "Resist-dye and print traditions" },
      {
        kind: "list",
        items: [
          "Ikat (Odisha, Telangana, Gujarat): yarn dyed before weaving, giving the pattern its soft, feathered edge.",
          "Bandhani (Gujarat, Rajasthan): tie-dye in tiny knots, forming dotted fields of colour.",
          "Block print (Rajasthan — Bagru, Sanganer): hand-carved wooden blocks, often with natural dyes.",
        ],
      },
      { kind: "h2", text: "Buying handwoven well" },
      {
        kind: "p",
        text: "Check the reverse — handloom looks worked on both sides. Look for a [GI mark](/guides/what-does-gi-tag-mean-for-buyers) where the textile has one (many on this list do). And buy where the weaver is named and paid. [Browse textiles on haat](/c).",
      },
    ],
    faqs: [
      {
        q: "How can I tell real Pashmina from a blend?",
        a: "Genuine Pashmina is exceptionally fine, warm, and light, and is never cheap. Buy from a verified source; a GI or lab certification removes the guesswork.",
      },
      {
        q: "Why are handwoven textiles more expensive?",
        a: "They take days or weeks on a hand loom, often with hand-spun yarn and natural dye. You're paying for skilled human time, not a print run.",
      },
    ],
    cta: {
      heading: "Find your textile",
      body: "Explore handwoven pieces from verified weavers across India, priced clearly and shipped to your door.",
      href: "/c",
      label: "Browse textiles",
    },
    related: [
      "indian-crafts-by-region",
      "how-to-identify-authentic-indian-handicrafts",
      "caring-for-handmade-indian-products",
    ],
  },

  {
    slug: "indian-crafts-by-region",
    title: "Indian crafts by region: a state-by-state guide",
    description:
      "A tour of India's craft map — which states are known for which handmade traditions, from Kashmiri Pashmina to Rajasthani blue pottery to Tamil bronze.",
    audience: "buyers",
    category: "Craft guides",
    updatedAt: UPDATED,
    readMinutes: 7,
    intro:
      "India's crafts are deeply local — a technique perfected in one town over centuries. Knowing the map helps you buy the genuine article from the place that does it best.",
    body: [
      { kind: "h2", text: "North" },
      {
        kind: "list",
        items: [
          "Kashmir: Pashmina shawls, walnut wood carving, papier-mâché.",
          "Uttar Pradesh: Banarasi silk (Varanasi), brassware (Moradabad), chikankari embroidery (Lucknow).",
          "Rajasthan: blue pottery (Jaipur), block-printed textiles (Bagru, Sanganer), miniature painting.",
        ],
      },
      { kind: "h2", text: "West" },
      {
        kind: "list",
        items: [
          "Gujarat: Bandhani tie-dye, Patola double-ikat, mirror-work embroidery.",
          "Maharashtra: Paithani silk, Warli painting, Kolhapuri leather.",
        ],
      },
      { kind: "h2", text: "South" },
      {
        kind: "list",
        items: [
          "Tamil Nadu: Kanjivaram silk, Thanjavur bronze and painting.",
          "Karnataka: Mysore silk and sandalwood, Channapatna lacquered wooden toys.",
          "Kerala: coir, Aranmula metal mirrors, screw-pine weaving.",
        ],
      },
      { kind: "h2", text: "East & Northeast" },
      {
        kind: "list",
        items: [
          "West Bengal: Kantha embroidery, terracotta, Dhokra metal casting.",
          "Odisha: Ikat (Sambalpuri), Pattachitra painting, silver filigree.",
          "Assam & the Northeast: Muga and Eri silk, cane and bamboo, tribal weaves.",
        ],
      },
    ],
    faqs: [
      {
        q: "Why does region matter so much for Indian crafts?",
        a: "Because the skill, materials, and design are place-specific and passed down locally. The genuine version of a craft usually comes from its home region — which is exactly what a GI tag protects.",
      },
      {
        q: "Can I browse haat by craft region?",
        a: "You can browse by category and discover the maker's city and state on each listing, so you know where a piece truly comes from.",
      },
    ],
    cta: {
      heading: "Shop India, region by region",
      body: "Every haat listing names the maker's city and state. Explore crafts from across India.",
      href: "/c",
      label: "Browse by craft",
    },
    related: [
      "guide-to-indian-handwoven-textiles",
      "where-to-buy-authentic-indian-handicrafts-online",
      "gifting-guide-indian-handicrafts",
    ],
  },

  {
    slug: "understanding-import-duties-buying-from-india",
    title: "Import duties when buying from India: what to expect",
    description:
      "How import duties and taxes work when you buy from India — de-minimis thresholds, DDP vs. DDU, and how to avoid a surprise bill at your door.",
    audience: "buyers",
    category: "Buying",
    updatedAt: UPDATED,
    readMinutes: 6,
    intro:
      "When a parcel crosses a border, your country may charge import duty and tax. Whether that lands as a surprise depends entirely on how the seller ships. Here's what to expect — and how to avoid the doorstep bill.",
    body: [
      { kind: "h2", text: "What you might be charged" },
      {
        kind: "p",
        text: "Two things: import duty (a tariff based on the product's HS code and value) and a local tax (VAT/GST/sales tax). Both depend on your country and the declared value of the goods plus shipping.",
      },
      { kind: "h2", text: "De-minimis: the small-parcel threshold" },
      {
        kind: "p",
        text: "Most countries set a value below which they don't charge duty (and sometimes tax). The US threshold is famously high ($800); others are much lower. Under it, you usually pay nothing; over it, expect a charge.",
      },
      { kind: "h2", text: "DDP vs. DDU — why the same parcel can cost differently" },
      {
        kind: "list",
        items: [
          "DDU/DAP: the courier collects duty and tax from you on delivery — the classic 'surprise bill at the door'.",
          "DDP: the seller has calculated and prepaid duty and tax, so the price you paid is the price, full stop.",
        ],
      },
      { kind: "h2", text: "How to avoid surprises" },
      {
        kind: "p",
        text: "Buy where the delivered total is shown before you pay. haat estimates the landed cost — shipping plus duties — on the product page and itemises it at checkout, so nothing extra is owed when the parcel arrives.",
      },
    ],
    faqs: [
      {
        q: "Will I always pay import duty on a parcel from India?",
        a: "No. If the value is under your country's de-minimis threshold, you typically pay nothing. Above it, duty and local tax may apply unless the seller has prepaid them (DDP).",
      },
      {
        q: "How do I know if a price includes duties?",
        a: "Look for a landed-cost breakdown before payment. haat itemises shipping, duties, and taxes at checkout for supported destinations.",
      },
    ],
    cta: {
      heading: "One price, to your door",
      body: "haat itemises the full delivered total — shipping, duties, taxes — before you pay, for 75+ countries. No surprises.",
      href: "/c",
      label: "Browse haat",
    },
    related: [
      "where-to-buy-authentic-indian-handicrafts-online",
      "hs-codes-for-indian-exports",
      "international-shipping-guide-for-indian-sellers",
    ],
  },

  {
    slug: "what-does-gi-tag-mean-for-buyers",
    title: "What a GI tag means when you're buying",
    description:
      "Geographical Indication (GI) tags, explained for buyers — what the mark guarantees, examples of GI-tagged Indian crafts, and how to verify one.",
    audience: "buyers",
    category: "Buying",
    updatedAt: UPDATED,
    readMinutes: 5,
    intro:
      "A GI tag is one of the strongest authenticity signals you can get when buying a traditional craft. It's not the seller's word — it's a legal recognition tied to a place. Here's what it means for you.",
    body: [
      { kind: "h2", text: "What the mark guarantees" },
      {
        kind: "p",
        text: "A Geographical Indication certifies that a product genuinely comes from a particular region and is made by its traditional method — Darjeeling tea from Darjeeling, Pashmina from Kashmir, Banarasi from Varanasi. A copy made elsewhere can't legitimately carry the name.",
      },
      { kind: "h2", text: "Some GI-tagged Indian crafts" },
      {
        kind: "list",
        items: [
          "Banarasi silk (Varanasi)",
          "Kashmir Pashmina",
          "Channapatna toys (Karnataka)",
          "Blue pottery of Jaipur",
          "Pochampally Ikat (Telangana)",
          "Madhubani painting (Bihar)",
        ],
      },
      { kind: "h2", text: "How to verify a GI claim" },
      {
        kind: "p",
        text: "A trustworthy seller or platform verifies a GI against India's official registry before displaying the mark. On haat, the brass GI mark beside a price appears only after we've checked the claim against the registry — read the artisan's angle in [GI tags explained for artisans](/guides/what-is-a-gi-tag).",
      },
    ],
    faqs: [
      {
        q: "Does a GI tag mean it's handmade?",
        a: "It means it's genuinely from the region and made by the recognised method, which for most Indian GI crafts is by hand. It's primarily an origin-and-authenticity guarantee.",
      },
      {
        q: "Is a GI piece worth more?",
        a: "Often, yes — because the mark removes doubt about authenticity. You're paying for the verified real thing rather than an imitation.",
      },
    ],
    cta: {
      heading: "Explore GI Treasures",
      body: "Browse pieces whose Geographical Indication we've verified against the official registry.",
      href: "/collections/gi-treasures",
      label: "See GI Treasures",
    },
    related: [
      "what-is-a-gi-tag",
      "how-to-identify-authentic-indian-handicrafts",
      "where-to-buy-authentic-indian-handicrafts-online",
    ],
  },

  {
    slug: "caring-for-handmade-indian-products",
    title: "Caring for handmade Indian products: textiles, brass, pottery and more",
    description:
      "How to clean, store, and care for handmade Indian goods — silk and handloom textiles, brass and copper, terracotta and pottery, wood and leather — so they last.",
    audience: "buyers",
    category: "Craft guides",
    updatedAt: UPDATED,
    readMinutes: 6,
    intro:
      "Handmade pieces reward a little care. Natural materials and traditional finishes behave differently from factory goods — treat them right and they age beautifully instead of wearing out.",
    body: [
      { kind: "h2", text: "Handloom and silk textiles" },
      {
        kind: "list",
        items: [
          "Dry-clean fine silk (Banarasi, Kanjivaram) or hand-wash gently in cold water where the maker allows.",
          "Store folded in cotton or muslin, away from direct sunlight; refold along different lines occasionally to avoid permanent creases.",
          "Keep zari (metallic thread) dry; moisture tarnishes it.",
        ],
      },
      { kind: "h2", text: "Brass and copper" },
      {
        kind: "p",
        text: "Both develop a natural patina. To brighten, use a paste of lemon and salt (or tamarind), rinse, and dry fully. Leave the patina if you prefer the aged look — many do.",
      },
      { kind: "h2", text: "Terracotta and pottery" },
      {
        kind: "p",
        text: "Unglazed terracotta is porous — season it and avoid sudden temperature changes. Hand-wash glazed pottery; treat decorative pieces as decorative unless the maker says they're food-safe.",
      },
      { kind: "h2", text: "Wood and leather" },
      {
        kind: "p",
        text: "Keep wood out of direct heat and sun; an occasional wipe of natural oil revives it. Condition leather and keep it dry. Both are natural and will shift slightly with their environment — that's the material living, not a fault.",
      },
    ],
    faqs: [
      {
        q: "Can I machine-wash handloom cotton?",
        a: "Often a gentle cold cycle is fine, but always follow the maker's care note — natural dyes can bleed on the first wash.",
      },
      {
        q: "Is patina on brass a problem?",
        a: "No. Patina is natural ageing and many people prize it. Polish only if you prefer the bright look.",
      },
    ],
    cta: {
      heading: "Pieces made to last",
      body: "Every haat listing carries the maker's materials and care notes, so you know exactly how to look after it.",
      href: "/c",
      label: "Browse haat",
    },
    related: [
      "guide-to-indian-handwoven-textiles",
      "how-to-identify-authentic-indian-handicrafts",
      "gifting-guide-indian-handicrafts",
    ],
  },

  {
    slug: "gifting-guide-indian-handicrafts",
    title: "A gifting guide to Indian handicrafts",
    description:
      "Thoughtful gift ideas from India's craft traditions — by occasion and recipient — and how to send a handmade gift abroad without customs surprises.",
    audience: "buyers",
    category: "Craft guides",
    updatedAt: UPDATED,
    readMinutes: 6,
    intro:
      "A handmade gift from India carries a story the recipient can hold — a maker, a place, a tradition. Here's how to choose one well, and send it across the world cleanly.",
    body: [
      { kind: "h2", text: "By occasion" },
      {
        kind: "list",
        items: [
          "Weddings: Banarasi or Kanjivaram silk, brass or silver homeware, a hand-painted heirloom.",
          "Housewarmings: blue pottery, terracotta, handwoven throws, brass lamps.",
          "Festive and seasonal: block-printed linens, spice sets, hand-poured or hand-cast décor.",
        ],
      },
      { kind: "h2", text: "By recipient" },
      {
        kind: "list",
        items: [
          "For the design lover: a GI-tagged textile or a sculptural ceramic.",
          "For the host: serveware in brass, copper, or hand-glazed pottery.",
          "For someone far from home: a craft from their own region — meaning travels.",
        ],
      },
      { kind: "h2", text: "Sending a gift abroad without surprises" },
      {
        kind: "p",
        text: "Choose a seller who ships duty-paid, so your recipient never gets a customs bill for a gift. On haat, duties for DDP destinations are collected in your checkout total — read [how import duties work](/guides/understanding-import-duties-buying-from-india) for the why.",
      },
    ],
    faqs: [
      {
        q: "Will my gift recipient have to pay anything on delivery?",
        a: "Not for DDP destinations — haat collects duties in your checkout total, so the gift arrives with nothing left to pay.",
      },
      {
        q: "Can I include a personal note or gift packaging?",
        a: "Many makers accommodate gift notes and careful packaging — check the listing or ask the seller through the platform.",
      },
    ],
    cta: {
      heading: "Find a gift with a story",
      body: "Browse handmade pieces from verified Indian makers, shipped to 75+ countries with the full cost shown before you pay.",
      href: "/collections",
      label: "Explore collections",
    },
    related: [
      "indian-crafts-by-region",
      "guide-to-indian-handwoven-textiles",
      "where-to-buy-authentic-indian-handicrafts-online",
    ],
  },
];
