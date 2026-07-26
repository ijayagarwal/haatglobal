import { inArray } from "drizzle-orm";
import Image from "next/image";
import Link from "next/link";
import { categoryHero } from "@/lib/buyer/category-images";
import { db } from "@/lib/db/client";
import { categories } from "@/lib/db/schema";
import { resolveCurrency } from "@/lib/preferences/currency";
import { formatShippingFrom } from "@/lib/pricing/display-price";

/**
 * Category portals — Design System v2 §09 B-01 section 2.
 *
 * "Made in India, made for the world." A compact 4-up row (2-up on mobile)
 * of landscape image cards, one per live category — the whole section fits
 * in a single screen so a first-time visitor sees the breadth of the
 * catalogue without scrolling past a wall of photography. No price, no CTA
 * — the image is the link. The hero image comes from categories.heroImage
 * when set; until then a tinted plate with a serif monogram keeps the slot
 * designed, not blank.
 */

// Every live category gets a portal. Keep these in sync with
// LIVE_CATEGORY_SLUGS (lib/categories/live.ts) — the rest collect demand
// via the vote section on /c rather than appearing in browse.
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
  {
    slug: "leather-bags",
    title: "Leather & Bags",
    note: "Hand-tooled, built to age well.",
    tint: "var(--color-amber-l)",
  },
] as const;

export async function CategoryPortals() {
  const [rows, currency] = await Promise.all([
    db
      .select({ slug: categories.slug, heroImage: categories.heroImage })
      .from(categories)
      .where(
        inArray(
          categories.slug,
          PORTALS.map((p) => p.slug),
        ),
      ),
    resolveCurrency(),
  ]);
  const heroBySlug = new Map(rows.map((r) => [r.slug, r.heroImage]));
  const shippingFrom = formatShippingFrom(currency);

  return (
    <section className="mx-auto max-w-[1280px] px-6 py-16 md:px-8 md:py-20">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-serif text-h2 mb-2 leading-tight">
            Made in India, made for the world.
          </h2>
          <p className="text-body text-stone max-w-xl">
            Start with a craft. Every piece is verifiably Indian — clear prices, shipping from{" "}
            {shippingFrom}.
          </p>
        </div>
        <Link
          href="/c"
          className="text-body-sm text-ink hidden underline-offset-4 hover:underline md:inline"
        >
          Browse all categories
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3 md:gap-6 lg:grid-cols-4">
        {PORTALS.map((p) => {
          const hero = categoryHero(p.slug, heroBySlug.get(p.slug));
          return (
            <Link key={p.slug} href={`/c/${p.slug}`} className="group block">
              <div
                className="rounded-card border-mist relative mb-3 aspect-[4/3] overflow-hidden border"
                style={hero ? undefined : { backgroundColor: p.tint }}
              >
                {hero ? (
                  <Image
                    src={hero}
                    alt={p.title}
                    fill
                    sizes="(min-width: 1024px) 25vw, 50vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                  />
                ) : (
                  <span
                    aria-hidden
                    className="font-serif text-ink/15 absolute inset-0 flex items-center justify-center text-[44px] leading-none"
                  >
                    {p.title.charAt(0)}
                  </span>
                )}
              </div>
              <h3 className="font-serif text-h4 group-hover:text-madder leading-snug transition-colors">
                {p.title}
              </h3>
              <p className="text-body-sm text-stone mt-0.5 line-clamp-1">{p.note}</p>
            </Link>
          );
        })}
      </div>

      {/*
       * Mobile twin of the header link, which is md:inline-only. On a phone
       * the portals grid ended with no way through to the full taxonomy —
       * these four tiles read as the whole catalogue rather than a doorway.
       */}
      <Link
        href="/c"
        className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper mt-8 flex min-h-11 items-center justify-center rounded-xs border px-5 py-2.5 font-medium transition-colors md:hidden"
      >
        Browse all categories
      </Link>
    </section>
  );
}
