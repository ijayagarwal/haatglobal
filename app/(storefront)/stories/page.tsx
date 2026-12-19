import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { db } from "@/lib/db/client";
import { products, sellerStories, sellers } from "@/lib/db/schema";
import { t } from "@/lib/i18n/t";
import { siteInfo } from "@/lib/site-info";
import { storyPublicUrl } from "@/lib/storage/story";

export const metadata: Metadata = {
  title: "Stories",
  description:
    "The makers behind haat. Verified artisans, family workshops, and craft co-operatives across India.",
  alternates: { canonical: `${siteInfo.url}/stories` },
};

/**
 * /stories — the artisan-story index. Every seller whose story has been
 * approved + published (sellers.storyPublished) gets a card here, linking
 * to their /sellers/{slug} story page.
 *
 * Quieter than the homepage strip — this is the deep destination, not
 * the curated rotation. Sorted by recently-updated so the freshest story
 * leads.
 */
export default async function StoriesIndexPage() {
  const rows = await db
    .select({
      sellerId: sellerStories.sellerId,
      slug: sellerStories.slug,
      craft: sellerStories.craft,
      bio: sellerStories.bio,
      workshopPhotos: sellerStories.workshopPhotos,
      businessName: sellers.businessName,
      city: sellers.city,
      state: sellers.state,
    })
    .from(sellerStories)
    .innerJoin(sellers, eq(sellers.id, sellerStories.sellerId))
    .where(and(eq(sellers.storyPublished, true)))
    .orderBy(desc(sellerStories.storyUpdatedAt));

  // Published-piece count per maker, so each card says how much work sits
  // behind the story (the story page now pages through all of it).
  const sellerIds = rows.map((r) => r.sellerId);
  const countRows =
    sellerIds.length === 0
      ? []
      : await db
          .select({ sellerId: products.sellerId, n: sql<number>`count(*)::int` })
          .from(products)
          .where(and(inArray(products.sellerId, sellerIds), eq(products.status, "published")))
          .groupBy(products.sellerId);
  const piecesBySeller = new Map(countRows.map((c) => [c.sellerId, c.n]));

  return (
    <main className="mx-auto max-w-[1280px] px-6 py-12 md:px-8 md:py-16">
      <header className="mb-12 md:mb-16">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Stories</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          The makers behind every piece.
        </h1>
        <p className="text-body text-stone mt-3 max-w-prose">
          Family workshops, craft co-operatives, and named artisans across India. Each story is
          written with the maker, not about them.
        </p>
      </header>

      {rows.length === 0 ? (
        <div className="border-mist bg-bone-d rounded-card border px-8 py-16 text-center">
          <p className="font-serif text-h3 text-ink mb-3">The first stories are being written.</p>
          <p className="text-body text-stone mx-auto max-w-md leading-relaxed">
            Our editorial team is sitting with the first wave of verified sellers — recording the
            origin stories, the workshop tours, the techniques. They land here soon.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-6">
            <Link
              href="/c"
              className="text-body-sm text-ink underline underline-offset-4 hover:text-madder"
            >
              Browse categories
            </Link>
            <Link
              href="/sell"
              className="text-body-sm text-stone hover:text-ink underline underline-offset-4"
            >
              Or sell on haat
            </Link>
          </div>
        </div>
      ) : (
        // Compact cards — 4:3 photos, 2-up on mobile / 4-up on desktop, so a
        // single screen shows several makers WITH their names and excerpts
        // (the old full-width 4:5 portraits pushed all text off-screen).
        <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:gap-x-6 lg:grid-cols-4">
          {rows.map((s) => {
            const location =
              s.city && s.state ? `${s.city}, ${s.state}` : (s.city ?? s.state ?? "India");
            const excerpt = s.bio
              ? `${s.bio.slice(0, 140).trim()}${s.bio.length > 140 ? "…" : ""}`
              : null;
            // Workshop portrait: seed data carried full http(s) URLs; real
            // uploads store a canonical "story/..." path that must be
            // resolved — otherwise the card showed an empty plate.
            const photoPath = s.workshopPhotos?.[0]?.path ?? null;
            const portrait = photoPath
              ? /^https?:\/\//.test(photoPath)
                ? photoPath
                : storyPublicUrl(photoPath)
              : null;
            const pieceCount = piecesBySeller.get(s.sellerId) ?? 0;
            return (
              <li key={s.slug}>
                <Link href={`/sellers/${s.slug}`} className="group block">
                  <div className="rounded-card border-mist bg-bone-d relative mb-3 aspect-[4/3] overflow-hidden border">
                    {portrait ? (
                      <Image
                        src={portrait}
                        alt={`${s.businessName ?? "Workshop"} workshop`}
                        fill
                        sizes="(min-width: 1024px) 25vw, 50vw"
                        className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center">
                        <span
                          aria-hidden
                          className="font-serif text-stone/55 text-[40px] leading-none"
                        >
                          {(s.businessName ?? "H").charAt(0).toUpperCase()}
                        </span>
                        <span className="text-stone text-caption uppercase tracking-[1.5px]">
                          {s.craft ?? "Maker"}
                        </span>
                      </div>
                    )}
                  </div>
                  <p className="text-caption text-stone mb-1 uppercase tracking-[1.5px]">
                    {s.craft ?? "Maker"} · {location}
                  </p>
                  <h2 className="font-serif text-h4 text-ink group-hover:text-madder leading-snug transition-colors">
                    {s.businessName}
                  </h2>
                  {excerpt && (
                    <p className="text-body-sm text-stone mt-1 line-clamp-2 leading-relaxed">
                      {excerpt}
                    </p>
                  )}
                  {pieceCount > 0 && (
                    <p className="text-caption text-ink mt-2 font-medium tabular-nums underline-offset-4 group-hover:underline">
                      {pieceCount === 1
                        ? t("stories.seeOnePiece")
                        : t("stories.seeAllPieces", { count: pieceCount })}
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
