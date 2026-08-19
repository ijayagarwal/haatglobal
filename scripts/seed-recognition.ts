/**
 * Seed the recognition strip with the logos committed under
 * /public/recognition. Idempotent — re-running updates the existing row
 * rather than duplicating it.
 *
 *   npm run db:seed:recognition
 *
 * Builds its own postgres client from .env.local rather than importing
 * @/lib/db/client: that module pulls lib/env.ts, which validates the FULL
 * server environment (Supabase keys, payment creds, …) at import time. A
 * seed script only needs a database URL, and shouldn't fail because an
 * unrelated key is absent. Same pattern as scripts/seed-categories.ts.
 *
 * IMPORTANT: the `group` on each row is the claim the homepage prints under
 * the logo ("Backed by", "Built with", …). These defaults are a starting
 * point — check every one against the actual relationship before this goes
 * live, and change it in /admin/homepage if it's wrong. Naming a stronger
 * relationship than exists is the kind of thing a buyer, a journalist, or
 * the company itself will eventually check.
 */

import { config } from "dotenv";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { recognitionLogos } from "../lib/db/schema/site-content";

config({ path: ".env.local" });

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  throw new Error("DIRECT_URL or DATABASE_URL must be set in .env.local");
}

type SeedLogo = {
  name: string;
  logoUrl: string;
  href: string;
  group: "grant_from" | "backed_by" | "supported_by" | "featured_in";
  position: number;
};

const SEED: SeedLogo[] = [
  {
    name: "Y Combinator",
    logoUrl: "/recognition/y-combinator.svg",
    href: "https://www.ycombinator.com",
    group: "supported_by",
    position: 10,
  },
  {
    name: "TiE",
    logoUrl: "/recognition/tie.jpeg",
    href: "https://tie.org",
    group: "supported_by",
    position: 20,
  },
  {
    name: "Razorpay Rize",
    logoUrl: "/recognition/razorpay-rize.svg",
    href: "https://razorpay.com/rize/",
    group: "supported_by",
    position: 30,
  },
  {
    name: "Supabase",
    logoUrl: "/recognition/supabase.png",
    href: "https://supabase.com",
    group: "supported_by",
    position: 40,
  },
  {
    name: "ElevenLabs",
    logoUrl: "/recognition/elevenlabs.png",
    href: "https://elevenlabs.io",
    group: "supported_by",
    position: 50,
  },
  {
    name: "Notion",
    logoUrl: "/recognition/notion.png",
    href: "https://notion.so",
    group: "supported_by",
    position: 60,
  },
  {
    name: "TinyFish",
    logoUrl: "/recognition/tinyfish.svg",
    href: "https://tinyfish.ai",
    group: "supported_by",
    position: 70,
  },
];

async function main() {
  const client = postgres(url as string, { max: 1 });
  const db = drizzle(client);

  for (const row of SEED) {
    const [existing] = await db
      .select({ id: recognitionLogos.id })
      .from(recognitionLogos)
      .where(eq(recognitionLogos.name, row.name))
      .limit(1);

    if (existing) {
      await db
        .update(recognitionLogos)
        .set({
          logoUrl: row.logoUrl,
          href: row.href,
          group: row.group,
          position: row.position,
          active: true,
        })
        .where(eq(recognitionLogos.id, existing.id));
      console.log(`updated  ${row.name}`);
    } else {
      await db.insert(recognitionLogos).values(row);
      console.log(`inserted ${row.name}`);
    }
  }

  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(recognitionLogos)
    .where(eq(recognitionLogos.active, true));
  console.log(`\n✓ done. ${n} active logos. Review each relationship at /admin/homepage.`);

  await client.end();
}

main().catch((err) => {
  console.error("✗ seed failed:", err);
  process.exit(1);
});
