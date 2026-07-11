import { and, asc, eq, isNotNull, lte, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { db } from "@/lib/db/client";
import { collectionProducts, collections, productMedia, products } from "@/lib/db/schema";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";

export const metadata: Metadata = {
  title: "India Collections",
  description:
    "Editorial picks across the haat — handwoven silks, jewellery, and craft, grouped for occasions and seasons.",
  alternates: { canonical: `${siteInfo.url}/collections` },
};

type CollectionRow = {
  slug: string;
  nameEn: string;
  kicker: string | null;
  introEn: string | null;
  heroImageUrl: string | null;
  heroOverlayTint: string | null;
  isFeatured: boolean;
  productCount: number;
};

/**
 * /collections — index of every published India Collection, rebuilt as an
 * editorial surface rather than a flat grid:
 *
 *   • The featured collection leads full-width — a wide hero card with the
 *     name and intro set over the photo.
 *   • The rest sit in a 2/3-up grid; each card carries a strip of up to
 *     three product photos from inside the collection, so a card shows
 *     WHAT'S in the edit, not just a title.
 *
 * No filter sidebar — collections are themselves the filter.
 */
export default async function CollectionsIndexPage() {
  const rows: CollectionRow[] = await db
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

  // Up to three product photos per collection — the strip that makes each
  // card show its contents. One query, grouped + sliced in JS (few
  // collections at MVP).
  const photoRows = await db
    .select({
      slug: collections.slug,
      url: productMedia.url,
      storagePath: productMedia.storagePath,
      position: collectionProducts.position,
    })
    .from(collectionProducts)
    .innerJoin(collections, eq(collections.id, collectionProducts.collectionId))
    .innerJoin(products, eq(products.id, collectionProducts.productId))
    .innerJoin(
      productMedia,
      and(eq(productMedia.productId, products.id), eq(productMedia.isPrimary, true)),
    )
    .where(
      and(
        isNotNull(collections.publishedAt),
        lte(collections.publishedAt, new Date()),
        eq(products.status, "published"),
      ),
    )
    .orderBy(asc(collectionProducts.position));
  const thumbsBySlug = new Map<string, string[]>();
  for (const p of photoRows) {
    const list = thumbsBySlug.get(p.slug) ?? [];
    if (list.length < 3) {
      list.push(p.url ?? productPhotoPublicUrl(p.storagePath));
      thumbsBySlug.set(p.slug, list);
    }
  }

  const featured = rows.find((r) => r.isFeatured) ?? rows[0] ?? null;
  const rest = rows.filter((r) => r !== featured);

  return (
    <main className="mx-auto max-w-[1280px] px-6 py-12 md:px-8 md:py-16">
      <header className="mb-10 md:mb-12">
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
            Our editorial team is finalising the launch collections. They land soon.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-6">
            <Link
              href="/c"
              className="text-body-sm text-ink underline underline-offset-4 hover:text-madder"
            >
              Browse the haat
            </Link>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-10 md:gap-12">
          {featured && <FeaturedCard row={featured} />}

          {rest.length > 0 && (
            <ul className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {rest.map((c) => (
                <li key={c.slug}>
                  <CollectionCard row={c} thumbs={thumbsBySlug.get(c.slug) ?? []} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </main>
  );
}

/** Small strip of product photos — the "what's inside" teaser. */
function ThumbStrip({ thumbs, name }: { thumbs: string[]; name: string }) {
  if (thumbs.length === 0) return null;
  return (
    <div className="mt-3 flex gap-2">
      {thumbs.map((url) => (
        <span
          key={url}
          className="border-mist bg-bone-d relative block aspect-[4/5] w-14 overflow-hidden rounded-xs border"
        >
          <Image
            src={url}
            alt={`From the ${name} collection`}
            fill
            sizes="56px"
            className="object-cover"
          />
        </span>
      ))}
    </div>
  );
}

function FeaturedCard({ row }: { row: CollectionRow }) {
  const tint = row.heroOverlayTint ?? "var(--color-bone-d)";
  return (
    <Link
      href={`/collections/${row.slug}`}
      aria-label={`Open the ${row.nameEn} collection`}
      className="group border-mist rounded-card relative block overflow-hidden border"
    >
      <div
        className="relative flex min-h-[300px] items-end md:min-h-[380px]"
        style={
          row.heroImageUrl
            ? {
                backgroundImage: `linear-gradient(to top, rgba(20,17,12,0.65), rgba(20,17,12,0.05)), url(${row.heroImageUrl})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : { backgroundColor: tint }
        }
      >
        <span className="bg-paper text-ink text-caption absolute end-4 top-4 rounded-pill px-2.5 py-0.5 font-medium uppercase tracking-[1.5px]">
          Featured
        </span>
        <div className="w-full p-6 md:p-10">
          <p
            className={`text-caption uppercase tracking-[1.5px] ${row.heroImageUrl ? "text-paper/80" : "text-stone"}`}
          >
            {row.kicker ?? "Collection"} · {row.productCount}{" "}
            {row.productCount === 1 ? "piece" : "pieces"}
          </p>
          <p
            className={`font-serif text-h1 leading-tight ${row.heroImageUrl ? "text-paper" : "text-ink"}`}
          >
            {row.nameEn}
          </p>
          {row.introEn && (
            <p
              className={`text-body mt-2 max-w-2xl leading-relaxed ${
                row.heroImageUrl ? "text-paper/85" : "text-stone"
              }`}
            >
              {row.introEn}
            </p>
          )}
        </div>
      </div>
    </Link>
  );
}

function CollectionCard({ row, thumbs }: { row: CollectionRow; thumbs: string[] }) {
  const tint = row.heroOverlayTint ?? "var(--color-bone-d)";
  return (
    <Link
      href={`/collections/${row.slug}`}
      aria-label={`Open the ${row.nameEn} collection`}
      className="group flex flex-col"
    >
      <div
        className="border-mist rounded-card relative mb-4 flex aspect-[16/9] items-end overflow-hidden border"
        style={
          row.heroImageUrl
            ? {
                backgroundImage: `linear-gradient(to top, rgba(20,17,12,0.55), rgba(20,17,12,0.05)), url(${row.heroImageUrl})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : { backgroundColor: tint }
        }
      >
        <div className="w-full p-4">
          <p
            className={`text-caption uppercase tracking-[1.5px] ${
              row.heroImageUrl ? "text-paper/80" : "text-stone"
            }`}
          >
            {row.kicker ?? "Collection"} · {row.productCount}{" "}
            {row.productCount === 1 ? "piece" : "pieces"}
          </p>
          <p
            className={`font-serif text-h3 leading-tight ${
              row.heroImageUrl ? "text-paper" : "text-ink"
            }`}
          >
            {row.nameEn}
          </p>
        </div>
      </div>
      {row.introEn && (
        <p className="text-body-sm text-stone line-clamp-2 leading-relaxed">{row.introEn}</p>
      )}
      <ThumbStrip thumbs={thumbs} name={row.nameEn} />
    </Link>
  );
}
