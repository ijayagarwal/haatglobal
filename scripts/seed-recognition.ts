/**
 * Seed the recognition strip with the logos committed under
 * /public/recognition. Idempotent — re-running updates the existing row
 * rather than duplicating it.
 *
 *   npx tsx scripts/seed-recognition.ts
 *
 * IMPORTANT: the `group` on each row is the claim the homepage prints above
 * the logo ("Backed by", "Built with", …). These defaults are a starting
 * point based on what each organisation most plausibly is to haat — check
 * every one against the actual relationship before this goes live, and
 * change it in /admin/homepage if it's wrong. Naming a stronger relationship
 * than exists is the kind of thing a buyer, a journalist, or the company
 * itself will eventually check.
 */

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { type NewRecognitionLogo, recognitionLogos } from "@/lib/db/schema";

const SEED: NewRecognitionLogo[] = [
  {
    name: "Y Combinator",
    logoUrl: "/recognition/y-combinator.svg",
    href: "https://www.ycombinator.com",
    group: "part_of",
    position: 10,
  },
  {
    name: "TiE",
    logoUrl: "/recognition/tie.jpeg",
    href: "https://tie.org",
    group: "part_of",
    position: 20,
  },
  {
    name: "Razorpay Rize",
    logoUrl: "/recognition/razorpay-rize.svg",
    href: "https://razorpay.com/rize/",
    group: "part_of",
    position: 30,
  },
  {
    name: "Supabase",
    logoUrl: "/recognition/supabase.png",
    href: "https://supabase.com",
    group: "built_with",
    position: 40,
  },
  {
    name: "ElevenLabs",
    logoUrl: "/recognition/elevenlabs.png",
    href: "https://elevenlabs.io",
    group: "built_with",
    position: 50,
  },
  {
    name: "Notion",
    logoUrl: "/recognition/notion.png",
    href: "https://notion.so",
    group: "built_with",
    position: 60,
  },
  {
    name: "TinyFish",
    logoUrl: "/recognition/tinyfish.svg",
    href: "https://tinyfish.ai",
    group: "built_with",
    position: 70,
  },
];

async function main() {
  for (const row of SEED) {
    const [existing] = await db
      .select({ id: recognitionLogos.id })
      .from(recognitionLogos)
      .where(eq(recognitionLogos.name, row.name))
      .limit(1);

    if (existing) {
      await db
        .update(recognitionLogos)
        .set({ logoUrl: row.logoUrl, href: row.href, group: row.group, position: row.position })
        .where(eq(recognitionLogos.id, existing.id));
      console.log(`updated  ${row.name}`);
    } else {
      await db.insert(recognitionLogos).values(row);
      console.log(`inserted ${row.name}`);
    }
  }
  console.log(
    `\n${SEED.length} logos seeded. Review the relationship label on each at /admin/homepage.`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
