/**
 * Phase 2 seed (P2.C096).
 *
 * Inserts 3 sellers + 12 published products + stories + photos + embeddings,
 * so the buyer surface (storefront, /products/[slug], /sellers/[slug]) and
 * the seller surface (listings table, dashboard) have honest live data to
 * demo against at Phase 2 exit.
 *
 *   npm run db:seed:phase2
 *
 * Idempotent — re-runnable. Keyed by the synthetic seed user emails
 * (priya / rajesh / sophie @seed.haat.local). If a row already exists
 * for that email, the script updates it instead of duplicating.
 *
 * Bypasses Supabase Auth — users are inserted directly. These seed
 * accounts are demo data only and cannot log in via the normal flow.
 * The users table has no ORM-level FK to auth.users (deliberate, per
 * BACKLOG P4.C081), so this is safe.
 */

import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { mockEmbed } from "../lib/ai/embeddings/mock";
import {
  categories,
  productMedia,
  products,
  sellerStories,
  sellers,
  users,
} from "../lib/db/schema";
import { computeExportReadinessScore } from "../lib/listing/export-readiness";

config({ path: ".env.local" });

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) throw new Error("DIRECT_URL or DATABASE_URL must be set in .env.local");

// ---------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------

type SeedProduct = {
  titleEn: string;
  descriptionEn: string;
  hsCode: string;
  weightG: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  basePriceInr: number;
  giTagCertified: boolean;
  giTagRegion?: string;
  categorySlug: string;
  searchTags: string[];
  // Picsum.photos seeded by slug — same slug, same image each run.
  photoSeed: string;
};

type SeedSeller = {
  email: string;
  name: string;
  businessName: string;
  city: string;
  state: string;
  pincode: string;
  craft: string;
  bio: string;
  originStory: string;
  tier: "new" | "verified" | "trade";
  storySlug: string;
  totalOrders: number;
  avgRating: number | null;
  storyPhotos: string[]; // picsum seeds
  products: SeedProduct[];
};

const SELLERS: SeedSeller[] = [
  {
    email: "priya@seed.haat.local",
    name: "Priya Sharma",
    businessName: "Sharma Handlooms",
    city: "Varanasi",
    state: "Uttar Pradesh",
    pincode: "221001",
    craft: "Handwoven Banarasi silks",
    bio: "Three generations of weavers on a jacquard loom in the Mubarakpur cluster. Priya took over from her father in 2014.",
    originStory:
      "My grandfather's loom is the same one I work today. The motifs we weave were drawn by his grandfather — Mughal-influenced florals that take three months to complete. Mubarakpur is a small cluster, but every weaver here knows every other one. We share thread, advice, and the occasional cup of chai when a setup goes wrong.",
    tier: "verified",
    storySlug: "priya-sharma-mubarakpur",
    totalOrders: 12,
    avgRating: 4.7,
    storyPhotos: ["priya-1", "priya-2"],
    products: [
      {
        titleEn: "Handwoven Banarasi silk shawl, madder-red ground",
        descriptionEn:
          "Woven on a traditional jacquard loom over twelve weeks in the Mubarakpur cluster near Varanasi. Pure mulberry silk warp and weft, with a soft cream floral motif on a deep madder-red ground and brass-coloured zari thread along the borders. Drape it as a stole or fold it over a coat for autumn wear.",
        hsCode: "621410",
        weightG: 480,
        lengthCm: 220,
        widthCm: 80,
        heightCm: 1,
        basePriceInr: 24000,
        giTagCertified: true,
        giTagRegion: "Banaras Brocades and Sarees",
        categorySlug: "handwoven-textiles",
        searchTags: [
          "banarasi silk",
          "handwoven shawl",
          "mulberry silk",
          "varanasi textiles",
          "zari border shawl",
        ],
        photoSeed: "shawl-madder",
      },
      {
        titleEn: "Banarasi silk dupatta, cream on indigo",
        descriptionEn:
          "Hand-loomed dupatta in pure silk. Cream floral booti on a deep indigo ground, with a hand-finished zari edge. Approximately 2.5 metres long. Pairs beautifully with a plain cotton kurta or a winter coat.",
        hsCode: "621410",
        weightG: 220,
        lengthCm: 250,
        widthCm: 70,
        heightCm: 1,
        basePriceInr: 12500,
        giTagCertified: true,
        giTagRegion: "Banaras Brocades and Sarees",
        categorySlug: "handwoven-textiles",
        searchTags: ["banarasi silk", "silk dupatta", "indigo dupatta", "varanasi textiles"],
        photoSeed: "dupatta-indigo",
      },
      {
        titleEn: "Hand-loomed silk stole, brass weave",
        descriptionEn:
          "A lighter weave for shoulder-season wear. Cream silk shot through with brass-coloured zari, in a small repeating motif drawn by Priya's grandfather. Each stole takes about four weeks to set up and weave.",
        hsCode: "621410",
        weightG: 180,
        lengthCm: 200,
        widthCm: 70,
        heightCm: 1,
        basePriceInr: 8500,
        giTagCertified: true,
        giTagRegion: "Banaras Brocades and Sarees",
        categorySlug: "handwoven-textiles",
        searchTags: ["silk stole", "banarasi silk", "varanasi textiles", "handwoven"],
        photoSeed: "stole-brass",
      },
      {
        titleEn: "Banarasi silk scarf, midnight blue",
        descriptionEn:
          "Square silk scarf, hand-loomed in the same cluster as Priya's shawls and dupattas. Midnight blue with a fine geometric border. 90 by 90 cm — wear at the neck, in the hair, or as a pocket square.",
        hsCode: "621410",
        weightG: 60,
        lengthCm: 90,
        widthCm: 90,
        heightCm: 1,
        basePriceInr: 4200,
        giTagCertified: false,
        categorySlug: "handwoven-textiles",
        searchTags: ["silk scarf", "banarasi silk", "midnight blue scarf", "handwoven"],
        photoSeed: "scarf-midnight",
      },
    ],
  },
  {
    email: "rajesh@seed.haat.local",
    name: "Rajesh Kumar",
    businessName: "Studio Neel",
    city: "Jaipur",
    state: "Rajasthan",
    pincode: "302001",
    craft: "Blue-pottery studio",
    bio: "Studio Neel is a small blue-pottery workshop in the Pink City. Rajesh apprenticed for eleven years before opening his own kiln in 2019.",
    originStory:
      "Blue pottery in Jaipur is a Persian craft, brought via Central Asia and adapted by Rajput patrons. We grind the same quartz, fuller's earth, and gum the masters did, and fire them at 850°C — too hot for porcelain, too cool for stoneware. Studio Neel works with a palette of cobalt, copper, and just a touch of manganese.",
    tier: "new",
    storySlug: "studio-neel-jaipur",
    totalOrders: 2,
    avgRating: null,
    storyPhotos: ["rajesh-1"],
    products: [
      {
        titleEn: "Hand-thrown blue-pottery vase, cobalt floral",
        descriptionEn:
          "Quartz-bodied blue pottery, fired once at 850°C in our Jaipur kiln. Cobalt floral motif freehand-painted on a clear glaze — no two are identical. Stands 28 cm tall; suitable for cut flowers or as a standalone object.",
        hsCode: "691490",
        weightG: 1100,
        lengthCm: 16,
        widthCm: 16,
        heightCm: 28,
        basePriceInr: 6200,
        giTagCertified: true,
        giTagRegion: "Blue Pottery of Jaipur",
        categorySlug: "heritage-home",
        searchTags: ["blue pottery", "jaipur pottery", "hand-thrown vase", "rajasthani craft"],
        photoSeed: "vase-cobalt",
      },
      {
        titleEn: "Blue-pottery dinner plate, set of four",
        descriptionEn:
          "Wheel-thrown blue-pottery plates with a fine geometric border in cobalt and copper. 26 cm in diameter, dishwasher-safe at moderate temperatures. Hand-painted, so colour intensity varies slightly across the set.",
        hsCode: "691200",
        weightG: 2400,
        lengthCm: 26,
        widthCm: 26,
        heightCm: 4,
        basePriceInr: 4800,
        giTagCertified: true,
        giTagRegion: "Blue Pottery of Jaipur",
        categorySlug: "heritage-home",
        searchTags: ["blue pottery", "dinner plate set", "jaipur pottery", "rajasthani craft"],
        photoSeed: "plates-cobalt",
      },
      {
        titleEn: "Blue-pottery tea light holders, pair",
        descriptionEn:
          "Two short tea light holders, 8 cm tall, hand-painted with the same cobalt floral motif as our larger pieces. Sold as a pair. Suitable for unscented tea lights only — never beeswax, which can crack the glaze.",
        hsCode: "691490",
        weightG: 320,
        lengthCm: 8,
        widthCm: 8,
        heightCm: 8,
        basePriceInr: 1800,
        giTagCertified: false,
        categorySlug: "heritage-home",
        searchTags: ["blue pottery", "tea light holder", "jaipur pottery", "rajasthani craft"],
        photoSeed: "tealights-cobalt",
      },
      {
        titleEn: "Blue-pottery serving bowl, large",
        descriptionEn:
          "Generous mixing or serving bowl, 28 cm across and 12 cm deep. Cobalt geometric band with a hand-painted copper centre. Wheel-thrown, single-fired, glazed by hand. Each carries the studio's small N mark on the underside.",
        hsCode: "691200",
        weightG: 1900,
        lengthCm: 28,
        widthCm: 28,
        heightCm: 12,
        basePriceInr: 5400,
        giTagCertified: true,
        giTagRegion: "Blue Pottery of Jaipur",
        categorySlug: "heritage-home",
        searchTags: ["blue pottery", "serving bowl", "jaipur pottery", "rajasthani craft"],
        photoSeed: "bowl-cobalt",
      },
    ],
  },
  {
    email: "sophie@seed.haat.local",
    name: "Sophie Mathew",
    businessName: "Kochi Spice Collective",
    city: "Kochi",
    state: "Kerala",
    pincode: "682001",
    craft: "Single-origin spice + slow-pressed oils",
    bio: "A small collective of seven Kerala spice farms, working in pepper, cardamom, clove, and mustard. Sophie runs sourcing and shipping from Fort Kochi.",
    originStory:
      "Spice is our oldest export — Romans, Arabs, Portuguese, Dutch, all came for the same Malabar pepper we still grow. The collective started in 2017 when seven farms decided to skip the middlemen. We source single-origin, dry on the farm, and ship in vacuum-sealed batches.",
    tier: "verified",
    storySlug: "kochi-spice-collective",
    totalOrders: 28,
    avgRating: 4.8,
    storyPhotos: ["sophie-1", "sophie-2"],
    products: [
      {
        titleEn: "Malabar black pepper, single estate, 250 g",
        descriptionEn:
          "Whole peppercorns from a single farm in Wayanad. Vine-ripened, sun-dried, and packed within 30 days of harvest. Aromatic, slightly citric, with a long finish. Shipped in a 250 g resealable pouch.",
        hsCode: "090411",
        weightG: 260,
        lengthCm: 14,
        widthCm: 10,
        heightCm: 3,
        basePriceInr: 950,
        giTagCertified: true,
        giTagRegion: "Malabar Pepper",
        categorySlug: "spice-flavour",
        searchTags: ["malabar pepper", "single origin spice", "wayanad pepper", "indian spice"],
        photoSeed: "pepper-wayanad",
      },
      {
        titleEn: "Idukki green cardamom pods, 100 g",
        descriptionEn:
          "Bright-green pods from a small Idukki estate, harvested when the seeds are at peak oil. Use whole in pulao, smashed in chai, or ground fresh for desserts. 100 g vacuum-sealed pouch.",
        hsCode: "090830",
        weightG: 110,
        lengthCm: 12,
        widthCm: 8,
        heightCm: 3,
        basePriceInr: 1450,
        giTagCertified: false,
        categorySlug: "spice-flavour",
        searchTags: ["green cardamom", "idukki cardamom", "indian spice", "single origin"],
        photoSeed: "cardamom-idukki",
      },
      {
        titleEn: "Cold-pressed coconut oil, 500 ml",
        descriptionEn:
          "Slow-pressed in a wood-driven ghana from coconuts grown along the Kerala backwaters. No heat, no solvents, no refining. Light coconut aroma, suitable for cooking, hair, or skin. 500 ml amber glass bottle.",
        hsCode: "151311",
        weightG: 550,
        lengthCm: 8,
        widthCm: 8,
        heightCm: 20,
        basePriceInr: 850,
        giTagCertified: false,
        categorySlug: "spice-flavour",
        searchTags: ["coconut oil", "cold pressed oil", "kerala coconut", "ayurvedic oil"],
        photoSeed: "coconut-oil",
      },
      {
        titleEn: "Hand-tempered mustard pickle, 200 g",
        descriptionEn:
          "A bright Kerala mustard pickle, tempered with curry leaves and asafoetida in slow-pressed gingelly oil. Mustard seeds from our Tamil Nadu partner farm; everything else from within 60 km of Kochi. 200 g glass jar.",
        hsCode: "200599",
        weightG: 280,
        lengthCm: 7,
        widthCm: 7,
        heightCm: 9,
        basePriceInr: 540,
        giTagCertified: false,
        categorySlug: "spice-flavour",
        searchTags: ["mustard pickle", "kerala pickle", "indian pickle", "single origin"],
        photoSeed: "pickle-mustard",
      },
    ],
  },
  {
    email: "anand@seed.haat.local",
    name: "Anand Verma",
    businessName: "Verma Brass Works",
    city: "Moradabad",
    state: "Uttar Pradesh",
    pincode: "244001",
    craft: "Hand-engraved brass + bronzeware",
    bio: "Verma Brass Works has supplied galleries and hotel groups across Europe since 1998. Anand runs the floor; his cousin Vikram manages the export desk.",
    originStory:
      "Moradabad has been working brass for four hundred years. We're a mid-sized workshop — twelve artisans, three engravers, one polishing line — small enough that every piece passes Anand's bench before it ships, large enough to take a 5,000-unit hotel commission without losing the engraving hand.",
    tier: "trade",
    storySlug: "verma-brass-works-moradabad",
    totalOrders: 84,
    avgRating: 4.6,
    storyPhotos: ["anand-1", "anand-2"],
    products: [
      {
        titleEn: "Hand-engraved brass tray, lotus border",
        descriptionEn:
          "Cast brass tray, hand-engraved with a lotus-and-vine border by Mohan, our senior engraver of nineteen years. 35 cm across, weighs just over a kilo. Lacquered to slow tarnish; re-lacquer every two years with the kit we include.",
        hsCode: "830629",
        weightG: 1100,
        lengthCm: 35,
        widthCm: 35,
        heightCm: 2,
        basePriceInr: 4800,
        giTagCertified: true,
        giTagRegion: "Moradabad Metal Craft",
        categorySlug: "heritage-home",
        searchTags: ["brass tray", "moradabad brass", "engraved brass", "indian brassware"],
        photoSeed: "brass-tray-lotus",
      },
      {
        titleEn: "Brass pooja bell, cast and lathed",
        descriptionEn:
          "Solid cast brass bell, lathed for a clean clang. 12 cm tall with a turned wooden handle. Tone is bright but not piercing — suitable for a small altar or as a contemplative object. Hand-finished.",
        hsCode: "830610",
        weightG: 380,
        lengthCm: 8,
        widthCm: 8,
        heightCm: 12,
        basePriceInr: 1600,
        giTagCertified: true,
        giTagRegion: "Moradabad Metal Craft",
        categorySlug: "heritage-home",
        searchTags: ["brass bell", "pooja bell", "moradabad brass", "indian brassware"],
        photoSeed: "brass-bell-pooja",
      },
      {
        titleEn: "Brass candle stand, twin arm",
        descriptionEn:
          "Twin-arm brass candle stand, 28 cm tall, hand-engraved with a fine geometric band. Holds standard taper candles. Each arm balanced so the flame sits true. Shipped in a soft cloth pouch.",
        hsCode: "830629",
        weightG: 920,
        lengthCm: 18,
        widthCm: 8,
        heightCm: 28,
        basePriceInr: 3600,
        giTagCertified: false,
        categorySlug: "heritage-home",
        searchTags: ["brass candle stand", "moradabad brass", "candle holder", "indian brassware"],
        photoSeed: "brass-candle-twin",
      },
      {
        titleEn: "Engraved bronze bowl, small",
        descriptionEn:
          "Hand-spun bronze bowl, 14 cm across, engraved with a hairline floral motif on the rim. Food-safe lining. Reads warm, not yellow — bronze patinas over years of handling, which most owners come to prefer.",
        hsCode: "740999",
        weightG: 480,
        lengthCm: 14,
        widthCm: 14,
        heightCm: 6,
        basePriceInr: 2400,
        giTagCertified: false,
        categorySlug: "heritage-home",
        searchTags: ["bronze bowl", "moradabad metalware", "engraved bowl", "indian bronze"],
        photoSeed: "bronze-bowl-small",
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function picsumUrl(seed: string, width = 800, height = 1000): string {
  return `https://picsum.photos/seed/${encodeURIComponent(seed)}/${width}/${height}`;
}

function slugifyProductTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function buildIndexableTextFromSeed(p: SeedProduct, categoryName: string): string {
  return [p.titleEn, p.descriptionEn, ...p.searchTags, categoryName]
    .filter((s) => s && s.trim().length > 0)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const client = postgres(url as string, { max: 1, prepare: false });
  const db = drizzle(client);

  console.log("→ Phase 2 seed");
  console.log(
    `  ${SELLERS.length} sellers, ${SELLERS.reduce((s, x) => s + x.products.length, 0)} products`,
  );

  // Resolve category ids in one pass.
  const catRows = await db
    .select({ id: categories.id, slug: categories.slug, nameEn: categories.nameEn })
    .from(categories);
  const catBySlug = new Map(catRows.map((c) => [c.slug, { id: c.id, name: c.nameEn }]));

  for (const seed of SELLERS) {
    console.log(`\n→ seller: ${seed.name} (${seed.craft})`);

    // 1. user (insert-or-update)
    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, seed.email))
      .limit(1);
    const userId = existingUser?.id ?? randomUUID();
    if (existingUser) {
      await db.update(users).set({ name: seed.name, type: "seller" }).where(eq(users.id, userId));
    } else {
      await db.insert(users).values({
        id: userId,
        type: "seller",
        email: seed.email,
        name: seed.name,
      });
    }

    // 2. seller (insert-or-update)
    let sellerId: string;
    const [existingSeller] = await db
      .select({ id: sellers.id })
      .from(sellers)
      .where(eq(sellers.userId, userId))
      .limit(1);
    if (existingSeller) {
      sellerId = existingSeller.id;
      await db
        .update(sellers)
        .set({
          businessName: seed.businessName,
          businessType: "individual",
          tier: seed.tier,
          aadhaarVerified: true,
          panVerified: true,
          gstVerified: seed.tier !== "new",
          city: seed.city,
          state: seed.state,
          pincode: seed.pincode,
          categoryPrimary: seed.products[0]?.categorySlug ?? null,
          languagesSpoken: ["en", "hi"],
          storyPublished: true,
          totalOrders: seed.totalOrders,
          avgRating: seed.avgRating,
          onboardingCompletedAt: new Date(),
        })
        .where(eq(sellers.id, sellerId));
    } else {
      const [created] = await db
        .insert(sellers)
        .values({
          userId,
          businessName: seed.businessName,
          businessType: "individual",
          tier: seed.tier,
          aadhaarVerified: true,
          panVerified: true,
          gstVerified: seed.tier !== "new",
          city: seed.city,
          state: seed.state,
          pincode: seed.pincode,
          categoryPrimary: seed.products[0]?.categorySlug ?? null,
          languagesSpoken: ["en", "hi"],
          storyPublished: true,
          totalOrders: seed.totalOrders,
          avgRating: seed.avgRating,
          onboardingMethod: "web_self",
          onboardingCompletedAt: new Date(),
        })
        .returning({ id: sellers.id });
      sellerId = created.id;
    }

    // 3. seller_stories
    const workshopPhotos = seed.storyPhotos.map((p) => ({
      path: `seed/story/${p}.jpg`,
      alt: "",
    }));
    const [existingStory] = await db
      .select({ id: sellerStories.id })
      .from(sellerStories)
      .where(eq(sellerStories.sellerId, sellerId))
      .limit(1);
    if (existingStory) {
      await db
        .update(sellerStories)
        .set({
          slug: seed.storySlug,
          craft: seed.craft,
          bio: seed.bio,
          originStory: seed.originStory,
          workshopPhotos,
          storyUpdatedAt: new Date(),
        })
        .where(eq(sellerStories.id, existingStory.id));
    } else {
      await db.insert(sellerStories).values({
        sellerId,
        slug: seed.storySlug,
        craft: seed.craft,
        bio: seed.bio,
        originStory: seed.originStory,
        workshopPhotos,
        storyUpdatedAt: new Date(),
      });
    }

    // 4. products + media + ERS + embedding
    for (const product of seed.products) {
      const cat = catBySlug.get(product.categorySlug);
      if (!cat) {
        console.warn(`    ⚠ unknown category slug "${product.categorySlug}" — skipping`);
        continue;
      }
      const slug = slugifyProductTitle(product.titleEn);

      const [existingProduct] = await db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.slug, slug))
        .limit(1);

      // SeedProduct.basePriceInr is in rupees for readability; convert to paise.
      const basePricePaise = product.basePriceInr * 100;

      // ERS using the live scorer.
      const { score: ers } = computeExportReadinessScore({
        titleEn: product.titleEn,
        descriptionEn: product.descriptionEn,
        hsCode: product.hsCode,
        weightG: product.weightG,
        lengthCm: product.lengthCm,
        widthCm: product.widthCm,
        heightCm: product.heightCm,
        basePriceInr: basePricePaise,
        categoryId: cat.id,
        giTagCertified: product.giTagCertified,
        giTagRegion: product.giTagRegion ?? null,
        shipToCountryCodes: ["US", "GB", "AE"],
        photoCount: 3, // seeded below
        searchTags: product.searchTags,
      });

      const embedding = mockEmbed(buildIndexableTextFromSeed(product, cat.name));

      let productId: string;
      if (existingProduct) {
        productId = existingProduct.id;
        await db
          .update(products)
          .set({
            sellerId,
            categoryId: cat.id,
            status: "published",
            slug,
            titleEn: product.titleEn,
            descriptionEn: product.descriptionEn,
            hsCode: product.hsCode,
            weightG: product.weightG,
            lengthCm: product.lengthCm,
            widthCm: product.widthCm,
            heightCm: product.heightCm,
            shipToCountryCodes: ["US", "GB", "AE"],
            basePriceInr: basePricePaise,
            giTagCertified: product.giTagCertified,
            giTagRegion: product.giTagRegion ?? null,
            exportReadinessScore: ers,
            restrictedGoodsFlag: false,
            flaggedReasons: null,
            publishedAt: new Date(),
            searchEmbedding: embedding,
            aiMetadata: {
              searchTags: product.searchTags,
              categoryConfidence: 0.95,
              generatedAt: new Date().toISOString(),
              model: "seed",
              elapsedMs: 0,
            },
          })
          .where(eq(products.id, productId));
      } else {
        const [created] = await db
          .insert(products)
          .values({
            sellerId,
            categoryId: cat.id,
            status: "published",
            slug,
            titleEn: product.titleEn,
            descriptionEn: product.descriptionEn,
            hsCode: product.hsCode,
            weightG: product.weightG,
            lengthCm: product.lengthCm,
            widthCm: product.widthCm,
            heightCm: product.heightCm,
            shipToCountryCodes: ["US", "GB", "AE"],
            basePriceInr: basePricePaise,
            giTagCertified: product.giTagCertified,
            giTagRegion: product.giTagRegion ?? null,
            exportReadinessScore: ers,
            restrictedGoodsFlag: false,
            flaggedReasons: null,
            publishedAt: new Date(),
            searchEmbedding: embedding,
            aiMetadata: {
              searchTags: product.searchTags,
              categoryConfidence: 0.95,
              generatedAt: new Date().toISOString(),
              model: "seed",
              elapsedMs: 0,
            },
          })
          .returning({ id: products.id });
        productId = created.id;
      }

      // 5. media — 3 photos per product, Picsum URLs with seed= for stability.
      // Clear any existing seed media for the product, then re-insert.
      await db.delete(productMedia).where(eq(productMedia.productId, productId));
      const photoVariants = ["", "-b", "-c"];
      for (let i = 0; i < photoVariants.length; i++) {
        const seedKey = `${product.photoSeed}${photoVariants[i]}`;
        await db.insert(productMedia).values({
          productId,
          type: "image",
          storagePath: `seed/picsum/${seedKey}`,
          url: picsumUrl(seedKey),
          alt: "",
          isPrimary: i === 0,
          position: i,
        });
      }

      console.log(`    ✓ ${product.titleEn}  (ERS ${ers})`);
    }
  }

  // Quick verification.
  const [{ totalSellers }] = (await db
    .select({ totalSellers: sql<number>`count(*)::int` })
    .from(sellers)
    .limit(1)) as Array<{ totalSellers: number }>;
  const [{ totalPublished }] = (await db
    .select({ totalPublished: sql<number>`count(*)::int` })
    .from(products)
    .where(eq(products.status, "published"))
    .limit(1)) as Array<{ totalPublished: number }>;

  console.log(
    `\n✓ done — ${totalSellers} sellers, ${totalPublished} published listings now in DB.`,
  );

  await client.end();
}

// Re-export to silence the unused-import warning from the dual-import above.
export { computeExportReadinessScore };

main().catch((err) => {
  console.error("✗ seed failed:", err);
  process.exit(1);
});
