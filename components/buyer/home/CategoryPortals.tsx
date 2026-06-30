import { inArray } from "drizzle-orm";
import Image from "next/image";
import Link from "next/link";
import { categoryHero } from "@/lib/buyer/category-images";
import { db } from "@/lib/db/client";
import { categories } from "@/lib/db/schema";

/**
 * Three category portals — Design System v2 §09 B-01 section 2.
 *
 * "Made in India, made for the world." Each portal is a tall (4:5) editorial
 * image with a serif headline beneath. No price, no CTA — the image is the
 * link. The hero image comes from categories.heroImage when set; until then
 * a tinted plate with a serif monogram keeps the slot designed, not blank.
 */

// Three live categories featured on the home page. Keep these in sync with
// LIVE_CATEGORY_SLUGS (lib/categories/live.ts) — the rest collect demand at
// /requests rather than appearing in browse.
const PORTALS = [
  {
    slug: "handwoven-textiles",
    title: "Handwoven Textiles",
    note: "Silks of Banaras, cottons of Bhagalpur.",
    tint: "var(--color-indigo-l)",
  },
  {
    slug: "apparel",
    title: "Apparel",
    note: "Hand-stitched, naturally dyed.",
    tint: "var(--color-clay-l)",
  },
  {
    slug: "jewellery",
    title: "Jewellery",
    note: "Silver, gold, and the stones between.",
    tint: "var(--color-sage-l)",
  },
] as const;

export async function CategoryPortals() {
  const rows = await db
    .select({ slug: categories.slug, heroImage: categories.heroImage })
    .from(categories)
    .where(
      inArray(
        categories.slug,
        PORTALS.map((p) => p.slug),
      ),
    );
  const heroBySlug = new Map(rows.map((r) => [r.slug, r.heroImage]));

  return (
    <section className="mx-auto max-w-[1280px] px-6 py-24 md:px-8">
      <h2 className="font-serif text-h2 mb-2">Made in India, made for the world.</h2>
      <p className="text-body text-stone mb-10 max-w-xl">
        Start with a craft. Every piece is verifiably Indian, sent with shipping and duties already
        in the price.
      </p>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {PORTALS.map((p) => {
          const hero = categoryHero(p.slug, heroBySlug.get(p.slug));
          return (
            <Link key={p.slug} href={`/c/${p.slug}`} className="group block">
              <div
                className="rounded-card border-mist relative mb-4 aspect-[4/5] overflow-hidden border"
                style={hero ? undefined : { backgroundColor: p.tint }}
              >
                {hero ? (
                  <Image
                    src={hero}
                    alt={p.title}
                    fill
                    sizes="(min-width: 768px) 33vw, 100vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                  />
                ) : (
                  <span
                    aria-hidden
                    className="font-serif text-ink/15 absolute inset-0 flex items-center justify-center text-[64px] leading-none"
                  >
                    {p.title.charAt(0)}
                  </span>
                )}
              </div>
              <h3 className="font-serif text-h3 group-hover:text-madder transition-colors">
                {p.title}
              </h3>
              <p className="text-body-sm text-stone mt-1">{p.note}</p>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
