/**
 * Phase 5 seed (P5.C096).
 *
 * Adds B2B-shape data so the trade surfaces have honest demo
 * material at Phase 5 exit:
 *
 *   • 5 B2B buyer accounts (US, GB, DE, AE, SG procurement managers)
 *   • 3 historical RFQs spanning different states:
 *       1. Open RFQ with 2 submitted quotes (buyer comparison demo)
 *       2. Open RFQ with 1 submitted quote (early-arrival demo)
 *       3. Awarded RFQ with an accepted quote + contract row +
 *          partial production milestones (contract management demo)
 *
 * Run:    npm run db:seed:phase5
 *
 * Idempotent — keyed by the synthetic seed user emails
 * (david/sarah/klaus/khalid/lin @b2b.seed.haat.local). Re-running
 * upserts instead of duplicating.
 *
 * Depends on: phase 2 seller seed (priya / rajesh / sophie). Those
 * sellers fan out quotes against the seeded RFQs. Run phase 2
 * first if you haven't.
 *
 * Bypasses Supabase Auth — same pattern as phase 2.
 */

import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import {
  b2bProfiles,
  rfqContractPayments,
  rfqContractSignatures,
  rfqContracts,
  rfqProductionMilestones,
  rfqQuotes,
  rfqs,
  sellers,
  users,
} from "../lib/db/schema";
import { derivePaymentPlan } from "../lib/rfq/payment-paths";

config({ path: ".env.local" });

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) throw new Error("DIRECT_URL or DATABASE_URL must be set in .env.local");

const client = postgres(url, { max: 1 });
const db = drizzle(client);

const SEED_PREFIX = "@b2b.seed.haat.local";

type SeedBuyer = {
  email: string;
  name: string;
  businessName: string;
  country: string; // ISO-3166 alpha-2
  registrationNumber: string;
  website: string;
  businessEmail: string;
  sourcingInterests: {
    categories: string[];
    typicalQuantityBand: "small" | "medium" | "large" | "container";
    targetMarkets: string[];
  };
};

const buyers: SeedBuyer[] = [
  {
    email: `david${SEED_PREFIX}`,
    name: "David Whitaker",
    businessName: "Brooklyn Studio Sourcing",
    country: "US",
    registrationNumber: "EIN-12-3456789",
    website: "https://brooklynstudio.example",
    businessEmail: "procure@brooklynstudio.example",
    sourcingInterests: {
      categories: ["handwoven-textiles", "heritage-home"],
      typicalQuantityBand: "medium",
      targetMarkets: ["US", "CA"],
    },
  },
  {
    email: `sarah${SEED_PREFIX}`,
    name: "Sarah Lockwood",
    businessName: "Lockwood & Co.",
    country: "GB",
    registrationNumber: "CRN-09183746",
    website: "https://lockwoodandco.example",
    businessEmail: "buying@lockwoodandco.example",
    sourcingInterests: {
      categories: ["handwoven-textiles"],
      typicalQuantityBand: "large",
      targetMarkets: ["GB", "FR", "DE"],
    },
  },
  {
    email: `klaus${SEED_PREFIX}`,
    name: "Klaus Müller",
    businessName: "Müller Haus Handelsgesellschaft",
    country: "DE",
    registrationNumber: "HRB-118923",
    website: "https://mullerhaus.example",
    businessEmail: "einkauf@mullerhaus.example",
    sourcingInterests: {
      categories: ["heritage-home", "spice-flavour"],
      typicalQuantityBand: "container",
      targetMarkets: ["DE", "AT", "CH"],
    },
  },
  {
    email: `khalid${SEED_PREFIX}`,
    name: "Khalid Al-Mansouri",
    businessName: "Al-Mansouri Trading LLC",
    country: "AE",
    registrationNumber: "DED-7283910",
    website: "https://almansouri.example",
    businessEmail: "ops@almansouri.example",
    sourcingInterests: {
      categories: ["spice-flavour", "heritage-home"],
      typicalQuantityBand: "medium",
      targetMarkets: ["AE", "SA", "KW"],
    },
  },
  {
    email: `lin${SEED_PREFIX}`,
    name: "Lin Wei",
    businessName: "Wei Imports Pte Ltd",
    country: "SG",
    registrationNumber: "UEN-201734892K",
    website: "https://weiimports.example",
    businessEmail: "lin@weiimports.example",
    sourcingInterests: {
      categories: ["handwoven-textiles"],
      typicalQuantityBand: "medium",
      targetMarkets: ["SG", "MY"],
    },
  },
];

async function upsertBuyer(buyer: SeedBuyer): Promise<{ userId: string; profileId: string }> {
  // Upsert user row.
  const [existingUser] = await db.select().from(users).where(eq(users.email, buyer.email)).limit(1);
  let userId = existingUser?.id;
  if (!userId) {
    userId = randomUUID();
    await db.insert(users).values({
      id: userId,
      type: "b2b_buyer",
      email: buyer.email,
      name: buyer.name,
      countryCode: buyer.country,
    });
  } else {
    await db
      .update(users)
      .set({ type: "b2b_buyer", name: buyer.name, countryCode: buyer.country })
      .where(eq(users.id, userId));
  }

  const [existingProfile] = await db
    .select()
    .from(b2bProfiles)
    .where(eq(b2bProfiles.userId, userId))
    .limit(1);

  if (existingProfile) {
    await db
      .update(b2bProfiles)
      .set({
        businessName: buyer.businessName,
        country: buyer.country,
        registrationNumber: buyer.registrationNumber,
        website: buyer.website,
        businessEmail: buyer.businessEmail,
        sourcingInterests: buyer.sourcingInterests,
        // Pretend they all finished onboarding so the dashboard
        // doesn't nudge them.
        onboardingCompletedAt: new Date(),
      })
      .where(eq(b2bProfiles.id, existingProfile.id));
    return { userId, profileId: existingProfile.id };
  }

  const profileId = randomUUID();
  await db.insert(b2bProfiles).values({
    id: profileId,
    userId,
    businessName: buyer.businessName,
    country: buyer.country,
    registrationNumber: buyer.registrationNumber,
    website: buyer.website,
    businessEmail: buyer.businessEmail,
    sourcingInterests: buyer.sourcingInterests,
    onboardingCompletedAt: new Date(),
  });
  return { userId, profileId };
}

async function findSellerByBusinessName(name: string) {
  const [row] = await db.select().from(sellers).where(eq(sellers.businessName, name)).limit(1);
  return row ?? null;
}

async function clearSeedRfqs(buyerProfileIds: string[]): Promise<void> {
  // Cascade kicks in on rfqs deletion (rfq_quotes / rfq_contracts /
  // rfq_contract_signatures / rfq_contract_payments /
  // rfq_production_milestones all reference rfq with onDelete cascade).
  for (const id of buyerProfileIds) {
    await db.delete(rfqs).where(eq(rfqs.b2bProfileId, id));
  }
}

async function seedRfqOpenComparison(args: {
  buyerUserId: string;
  buyerProfileId: string;
  sellerA: typeof sellers.$inferSelect;
  sellerB: typeof sellers.$inferSelect;
}): Promise<void> {
  const closesAt = new Date(Date.now() + 30 * 60 * 60 * 1000); // 30h
  const rfqId = randomUUID();
  await db.insert(rfqs).values({
    id: rfqId,
    userId: args.buyerUserId,
    b2bProfileId: args.buyerProfileId,
    categorySlug: "handwoven-textiles",
    specs:
      "Handwoven cotton dish towels, GSM 200-220, undyed natural off-white, plain weave. " +
      "Sample pack first, then bulk. Cleanly hemmed; no synthetic blends.",
    referenceImageUrls: [],
    materials: ["cotton"],
    quantity: 5_000,
    quantityBand: "large",
    targetUnitPriceUsdMinor: 200, // $2.00
    deadline: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
    destinationCountry: "US",
    certifications: ["Fair Trade", "OEKO-TEX"],
    paymentTerms: ["NET30", "TT_30_70"],
    sampleRequested: true,
    status: "open",
    closesAt,
    matchedSellerIds: [args.sellerA.id, args.sellerB.id],
  });

  await db.insert(rfqQuotes).values([
    {
      id: randomUUID(),
      rfqId,
      sellerId: args.sellerA.id,
      status: "submitted",
      aiRankScore: 0.91,
      unitPriceUsdMinor: 185,
      moq: 500,
      leadTimeDays: 21,
      validityDays: 30,
      paymentTerms: ["TT_30_70"],
      certificationsHeld: ["Fair Trade", "OEKO-TEX"],
      notes:
        "We weave at 215 GSM in our cluster — full cert pack available. Ship from JNPT, transit ~14d to East Coast.",
      attachmentUrls: [],
      submittedAt: new Date(Date.now() - 4 * 60 * 60 * 1000),
    },
    {
      id: randomUUID(),
      rfqId,
      sellerId: args.sellerB.id,
      status: "submitted",
      aiRankScore: 0.74,
      unitPriceUsdMinor: 168,
      moq: 1_000,
      leadTimeDays: 28,
      validityDays: 30,
      paymentTerms: ["NET30"],
      certificationsHeld: ["OEKO-TEX"],
      notes: "Tightest price we can do without dropping the GSM. NET30 only.",
      attachmentUrls: [],
      submittedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    },
  ]);
}

async function seedRfqEarlyArrival(args: {
  buyerUserId: string;
  buyerProfileId: string;
  seller: typeof sellers.$inferSelect;
}): Promise<void> {
  const rfqId = randomUUID();
  await db.insert(rfqs).values({
    id: rfqId,
    userId: args.buyerUserId,
    b2bProfileId: args.buyerProfileId,
    categorySlug: "heritage-home",
    specs:
      "Hand-hammered brass diyas, height 4-5 cm, base diameter 7-8 cm, brushed finish. " +
      "Volume order for Diwali retail program.",
    referenceImageUrls: [],
    materials: ["brass"],
    quantity: 2_000,
    quantityBand: "medium",
    targetUnitPriceUsdMinor: 320,
    deadline: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    destinationCountry: "DE",
    certifications: [],
    paymentTerms: ["TT_50_50"],
    sampleRequested: true,
    status: "open",
    closesAt: new Date(Date.now() + 40 * 60 * 60 * 1000),
    matchedSellerIds: [args.seller.id],
  });

  await db.insert(rfqQuotes).values({
    id: randomUUID(),
    rfqId,
    sellerId: args.seller.id,
    status: "submitted",
    aiRankScore: 0.86,
    unitPriceUsdMinor: 295,
    moq: 500,
    leadTimeDays: 35,
    validityDays: 45,
    paymentTerms: ["TT_50_50"],
    certificationsHeld: [],
    notes: "Brass from Moradabad cluster. Brushed finish, hand-stamped underside as standard.",
    attachmentUrls: [],
    submittedAt: new Date(Date.now() - 1 * 60 * 60 * 1000),
  });
}

async function seedRfqAwarded(args: {
  buyerUserId: string;
  buyerProfileId: string;
  seller: typeof sellers.$inferSelect;
}): Promise<void> {
  const rfqId = randomUUID();
  const acceptedQuoteId = randomUUID();
  const now = new Date();
  const placedAt = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  await db.insert(rfqs).values({
    id: rfqId,
    userId: args.buyerUserId,
    b2bProfileId: args.buyerProfileId,
    categorySlug: "handwoven-textiles",
    specs:
      "Khadi cotton scarves, 200g GSM, naturally dyed indigo + madder, 200×80 cm with knotted fringe.",
    referenceImageUrls: [],
    materials: ["khadi", "cotton"],
    quantity: 1_200,
    quantityBand: "large",
    targetUnitPriceUsdMinor: 850,
    deadline: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    destinationCountry: "GB",
    certifications: ["GOTS"],
    paymentTerms: ["TT_30_70"],
    sampleRequested: false,
    status: "awarded",
    closesAt: new Date(placedAt.getTime() + 48 * 60 * 60 * 1000),
    matchedSellerIds: [args.seller.id],
    awardedQuoteId: acceptedQuoteId,
    awardedAt: new Date(placedAt.getTime() + 12 * 60 * 60 * 1000),
    createdAt: placedAt,
  });

  await db.insert(rfqQuotes).values({
    id: acceptedQuoteId,
    rfqId,
    sellerId: args.seller.id,
    status: "accepted",
    aiRankScore: 0.94,
    unitPriceUsdMinor: 820,
    moq: 200,
    leadTimeDays: 42,
    validityDays: 30,
    paymentTerms: ["TT_30_70"],
    certificationsHeld: ["GOTS"],
    notes: "Vegetable-dyed at our Pondicherry workshop. GOTS audit fresh from January.",
    attachmentUrls: [],
    submittedAt: new Date(placedAt.getTime() + 6 * 60 * 60 * 1000),
    acceptedAt: new Date(placedAt.getTime() + 12 * 60 * 60 * 1000),
    decidedAt: new Date(placedAt.getTime() + 12 * 60 * 60 * 1000),
  });

  const totalUsdMinor = 820 * 1200;
  const contractId = randomUUID();
  await db.insert(rfqContracts).values({
    id: contractId,
    rfqId,
    quoteId: acceptedQuoteId,
    sellerId: args.seller.id,
    b2bProfileId: args.buyerProfileId,
    unitPriceUsdMinor: 820,
    quantity: 1200,
    totalUsdMinor,
    leadTimeDays: 42,
    paymentTerms: ["TT_30_70"],
    createdAt: new Date(placedAt.getTime() + 12 * 60 * 60 * 1000),
  });

  await db.insert(rfqContractSignatures).values({
    contractId,
    party: "buyer",
    signatureName: "Sarah Lockwood",
    signedAt: new Date(placedAt.getTime() + 12 * 60 * 60 * 1000),
    signatureIp: "203.0.113.42",
  });

  const plan = derivePaymentPlan(totalUsdMinor, ["TT_30_70"]);
  await db.insert(rfqContractPayments).values(
    plan.installments.map((inst) => ({
      contractId,
      method: plan.method,
      role: inst.role,
      percent: inst.percent,
      amountUsdMinor: inst.amountUsdMinor,
      status: inst.role === "deposit" ? ("confirmed" as const) : ("pending" as const),
      submittedAt:
        inst.role === "deposit" ? new Date(placedAt.getTime() + 24 * 60 * 60 * 1000) : null,
      confirmedAt:
        inst.role === "deposit" ? new Date(placedAt.getTime() + 24 * 60 * 60 * 1000) : null,
      bankWireUtrRef: null,
    })),
  );

  await db.insert(rfqProductionMilestones).values([
    {
      contractId,
      milestone: "raw_materials",
      reachedAt: new Date(placedAt.getTime() + 2 * 24 * 60 * 60 * 1000),
      photos: [],
      sellerNote: "Yarn batched + dye lot reserved.",
    },
    {
      contractId,
      milestone: "in_production",
      reachedAt: new Date(placedAt.getTime() + 10 * 24 * 60 * 60 * 1000),
      photos: [],
      sellerNote: "On the looms now — 30% woven as of today.",
    },
  ]);
}

async function main(): Promise<void> {
  console.log("[seed-phase5] loading sellers from phase 2 seed…");
  const sellerA = await findSellerByBusinessName("Priya Sharma Handlooms");
  const sellerB = await findSellerByBusinessName("Rajesh Kumar & Sons");
  const sellerC = await findSellerByBusinessName("Sophie Verma Studio");
  if (!sellerA || !sellerB || !sellerC) {
    throw new Error("Phase-2 sellers not found. Run `npm run db:seed:phase2` before this script.");
  }

  console.log("[seed-phase5] upserting 5 B2B buyer accounts…");
  const buyerHandles: Array<{
    email: string;
    userId: string;
    profileId: string;
  }> = [];
  for (const buyer of buyers) {
    const { userId, profileId } = await upsertBuyer(buyer);
    buyerHandles.push({ email: buyer.email, userId, profileId });
  }

  console.log("[seed-phase5] clearing prior seed RFQs (cascade)…");
  await clearSeedRfqs(buyerHandles.map((b) => b.profileId));

  console.log("[seed-phase5] writing 3 historical RFQs…");
  const david = buyerHandles[0];
  const sarah = buyerHandles[1];
  const klaus = buyerHandles[2];
  if (!david || !sarah || !klaus) throw new Error("buyer handles missing");

  await seedRfqOpenComparison({
    buyerUserId: david.userId,
    buyerProfileId: david.profileId,
    sellerA,
    sellerB,
  });
  await seedRfqEarlyArrival({
    buyerUserId: klaus.userId,
    buyerProfileId: klaus.profileId,
    seller: sellerC,
  });
  await seedRfqAwarded({
    buyerUserId: sarah.userId,
    buyerProfileId: sarah.profileId,
    seller: sellerA,
  });

  console.log("[seed-phase5] done.");
}

main()
  .then(() => client.end())
  .catch(async (err) => {
    console.error(err);
    await client.end();
    process.exit(1);
  });
