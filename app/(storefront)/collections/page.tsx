import { and, asc, eq, isNotNull, lte, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db/client";
import { collectionProducts, collections } from "@/lib/db/schema";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  title: "India Collections",
  description:
    "Editorial picks across the haat — handwoven silks, blue pottery, spices, and craft, grouped for occasions and seasons.",
  alternates: { canonical: `${siteInfo.url}/collections` },
};

/**
 * /collections — index grid of every published India Collection.
 *
 * Card per collection: hero image (or tinted fallback) + kicker + name +
 * product count. Click → /collections/[slug]. Position drives display
 * order; isFeatured visually highlights the lead.
 *
 * No filter sidebar — collections are themselves the filter. The index
 * is a tight editorial surface, not a browse one.
 */
export default async function CollectionsIndexPage() {
  const rows = await db
    .select({
      slug: collections.slug,
      nameEn: collections.nameEn,
      kicker: collections.kicker,
      introEn: collections.introEn,
      heroImageUrl: collections.heroImageUrl,
      heroOverlayTint: collections.heroOverlayTint,
      isFeatured: collections.isFeatured,
      productCount: sql<number>`count(${collectionProducts.productId})::int`,
    })
    .from(collections)
    .leftJoin(collectionProducts, eq(collectionProducts.collectionId, collections.id))
    .where(and(isNotNull(collections.publishedAt), lte(collections.publishedAt, new Date())))
    .groupBy(collections.id)
    .orderBy(asc(collections.position));

  return (
    <main className="mx-auto max-w-[1280px] px-6 py-12 md:px-8 md:py-16">
      <header className="mb-12 md:mb-16">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">India Collections</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          Curated for the way you actually shop.
        </h1>
        <p className="text-body text-stone mt-3 max-w-prose">
          Each collection is a finished view — a handful of pieces picked for one occasion, season,
          or sensibility.
        </p>
      </header>

      {rows.length === 0 ? (
        <div className="border-mist bg-bone-d rounded-card border px-8 py-16 text-center">
          <p className="font-serif text-h3 text-ink mb-3">The first edit is being curated.</p>
          <p className="text-body text-stone mx-auto max-w-md leading-relaxed">
            Our editorial team is finalising the launch collections — Diwali Edit, Wedding
            Trousseau, and GI Treasures. They land soon.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-6">
            <Link
              href="/search"
              className="text-body-sm text-ink underline underline-offset-4 hover:text-madder"
            >
              Browse the haat
            </Link>
            <Link
              href="/c/handwoven-textiles"
              className="text-body-sm text-stone hover:text-ink underline underline-offset-4"
            >
              Or start with handwoven textiles
            </Link>
          </div>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((c) => {
            const tint = c.heroOverlayTint ?? "var(--color-bone-d)";
            return (
              <li key={c.slug}>
                <Link
                  href={`/collections/${c.slug}`}
                  className="group flex flex-col"
                  aria-label={`Open the ${c.nameEn} collection`}
                >
                  <div
                    className="border-mist rounded-card relative mb-5 aspect-[4/3] overflow-hidden border"
                    style={
                      c.heroImageUrl
                        ? {
                            backgroundImage: `linear-gradient(to top, rgba(20,17,12,0.55), rgba(20,17,12,0.05)), url(${c.heroImageUrl})`,
                            backgroundSize: "cover",
                            backgroundPosition: "center",
                          }
                        : { backgroundColor: tint }
                    }
                  >
                    {c.isFeatured && (
                      <span className="bg-paper text-ink text-caption absolute end-3 top-3 rounded-pill px-2.5 py-0.5 font-medium uppercase tracking-[1.5px]">
                        Featured
                      </span>
                    )}
                    {c.heroImageUrl && (
                      <div className="absolute inset-x-5 bottom-5">
                        <p className="text-paper/80 text-caption uppercase tracking-[1.5px]">
                          {c.kicker ?? "Collection"}
                        </p>
                        <p className="text-paper font-serif text-h2 leading-tight">{c.nameEn}</p>
                      </div>
                    )}
                  </div>
                  {!c.heroImageUrl && (
                    <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">
                      {c.kicker ?? "Collection"}
                    </p>
                  )}
                  <h2
                    className={`font-serif text-h3 text-ink group-hover:text-madder leading-tight transition-colors ${
                      c.heroImageUrl ? "" : "mb-1"
                    }`}
                  >
                    {c.nameEn}
                  </h2>
                  <p className="text-caption text-stone mt-2 tabular-nums">
                    {c.productCount} {c.productCount === 1 ? "piece" : "pieces"}
                  </p>
                  {c.introEn && (
                    <p className="text-body-sm text-stone mt-2 line-clamp-2 leading-relaxed">
                      {c.introEn}
                    </p>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
