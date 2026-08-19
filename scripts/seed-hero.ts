/**
 * Seed the default hero slide — the "Stories woven by hand." frame the
 * homepage has always opened on.
 *
 *   npm run db:seed:hero
 *
 * It becomes a normal row rather than staying hardcoded, so it sits first in
 * the slideshow and can be edited, reordered, or paused from /admin/homepage
 * like any other slide. Idempotent: re-running updates it in place, matched
 * on the headline.
 *
 * Own postgres client rather than @/lib/db/client — that module validates the
 * FULL server environment at import, and a seed script only needs a database
 * URL. Same pattern as scripts/seed-categories.ts.
 */

import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { heroSlides } from "../lib/db/schema/site-content";

config({ path: ".env.local" });

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  throw new Error("DIRECT_URL or DATABASE_URL must be set in .env.local");
}

const HEADLINE = "Stories woven by hand.";

async function main() {
  const client = postgres(url as string, { max: 1 });
  const db = drizzle(client);

  const row = {
    kind: "image" as const,
    // The committed brand still. Replace it from /admin/homepage whenever
    // there's a better photograph — the slide stays, the media changes.
    mediaUrl: "/categories/handwoven-textiles.webp",
    alt: "Handwoven textile on the loom",
    kicker: null,
    headline: HEADLINE,
    subhead:
      "A premium global marketplace for products made in India — verified sellers, honest prices, stories you can trust.",
    ctaLabel: "Browse the haat",
    ctaHref: "/c",
    linkMode: "button" as const,
    durationMs: 7000,
    allowAudio: false,
    mobileMediaUrl: null,
    fit: "cover" as const,
    focalX: 50,
    focalY: 50,
    mediaWidth: null,
    mediaHeight: null,
    showOverlay: true,
    // 0 keeps it first; every admin-added slide defaults to 0 too, so the
    // created_at tiebreak in loadHeroSlides keeps this one leading.
    position: 0,
    active: true,
  };

  const [existing] = await db
    .select({ id: heroSlides.id })
    .from(heroSlides)
    .where(eq(heroSlides.headline, HEADLINE))
    .limit(1);

  if (existing) {
    await db.update(heroSlides).set(row).where(eq(heroSlides.id, existing.id));
    console.log(`updated  "${HEADLINE}"`);
  } else {
    await db.insert(heroSlides).values(row);
    console.log(`inserted "${HEADLINE}"`);
  }

  console.log("\n✓ done. Edit or add slides at /admin/homepage.");
  await client.end();
}

main().catch((err) => {
  console.error("✗ seed failed:", err);
  process.exit(1);
});
