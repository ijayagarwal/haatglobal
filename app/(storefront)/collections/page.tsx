import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { and, asc, eq, isNotNull, lte, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { CollectionMosaic } from "@/components/buyer/collections/CollectionMosaic";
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

  // Up to four product photos per collection — these ARE the card cover
  // (see <CollectionMosaic />), not a decorative strip beneath it. One
  // query, grouped + sliced in JS (few collections at MVP).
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
    if (list.length < 4) {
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
          {featured && (
            <FeaturedCard row={featured} thumbs={thumbsBySlug.get(featured.slug) ?? []} />
          )}

          {/* Tighter gutters than the old layout: the cards are bordered
              objects now, so they hold their own edges and don't need a
              10-unit trench between rows to read as separate. */}
          {rest.length > 0 && (
            <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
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

/**
 * The featured edit — a magazine spread, not a banner. Editorial text sits on
 * paper beside a mosaic of the actual pieces, rather than being set over a
 * darkened photo where the type fought the image for contrast.
 */
function FeaturedCard({ row, thumbs }: { row: CollectionRow; thumbs: string[] }) {
  const tint = row.heroOverlayTint ?? "var(--color-bone-d)";
  return (
    <Link
      href={`/collections/${row.slug}`}
      aria-label={`Open the ${row.nameEn} collection`}
      className="group border-mist rounded-card bg-paper hover:border-ink block overflow-hidden border transition-colors duration-300 ease-[var(--ease-signature)]"
    >
      <div className="grid md:grid-cols-[minmax(0,44fr)_minmax(0,56fr)]">
        {/* Text panel leads on desktop; on mobile the imagery goes first so
            the page opens on photography rather than a wall of type. */}
        <div className="order-2 flex flex-col justify-center p-6 md:order-1 md:p-10">
          <p className="text-label text-stone mb-3 uppercase tracking-[2px]">
            Featured · {row.kicker ?? "Collection"}
          </p>
          <h2 className="font-serif text-h1 text-ink group-hover:text-madder leading-tight transition-colors duration-300">
            {row.nameEn}
          </h2>
          {row.introEn && (
            <p className="text-body text-stone mt-3 max-w-prose leading-relaxed">{row.introEn}</p>
          )}
          <p className="text-body-sm text-ink mt-6 inline-flex items-center gap-2 font-medium">
            Explore the edit
            <ArrowRight
              size={16}
              weight="bold"
              aria-hidden
              className="transition-transform duration-300 ease-[var(--ease-signature)] group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1"
            />
          </p>
          <p className="text-caption text-stone mt-2">
            {row.productCount} {row.productCount === 1 ? "piece" : "pieces"}
          </p>
        </div>

        <div className="order-1 relative min-h-[260px] md:order-2 md:min-h-[420px]">
          {row.heroImageUrl ? (
            <Image
              src={row.heroImageUrl}
              alt=""
              aria-hidden
              fill
              priority
              sizes="(min-width: 768px) 56vw, 100vw"
              className="object-cover transition-transform duration-500 ease-[var(--ease-signature)] group-hover:scale-[1.03]"
            />
          ) : (
            <CollectionMosaic
              photos={thumbs}
              name={row.nameEn}
              tint={tint}
              priority
              sizes="(min-width: 768px) 28vw, 50vw"
            />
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
      className="group border-mist bg-paper rounded-card hover:border-ink flex h-full flex-col overflow-hidden border transition-colors duration-300 ease-[var(--ease-signature)]"
    >
      {/* 4:3 keeps the mosaic tiles close to a product's own proportions;
          16:9 sliced every piece in half. */}
      <div className="border-mist relative aspect-[4/3] overflow-hidden border-b">
        {row.heroImageUrl ? (
          <Image
            src={row.heroImageUrl}
            alt=""
            aria-hidden
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-500 ease-[var(--ease-signature)] group-hover:scale-[1.04]"
          />
        ) : (
          <CollectionMosaic photos={thumbs} name={row.nameEn} tint={tint} />
        )}
        <span className="bg-paper/90 text-ink text-caption absolute end-3 top-3 rounded-pill px-2.5 py-0.5 font-medium backdrop-blur-sm">
          {row.productCount} {row.productCount === 1 ? "piece" : "pieces"}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <p className="text-label text-stone mb-1.5 uppercase tracking-[1.5px]">
          {row.kicker ?? "Collection"}
        </p>
        <h3 className="font-serif text-h3 text-ink group-hover:text-madder leading-tight transition-colors duration-300">
          {row.nameEn}
        </h3>
        {row.introEn && (
          <p className="text-body-sm text-stone mt-2 line-clamp-2 leading-relaxed">{row.introEn}</p>
        )}
        <p className="text-body-sm text-ink mt-auto inline-flex items-center gap-1.5 pt-4 font-medium">
          Explore
          <ArrowRight
            size={14}
            weight="bold"
            aria-hidden
            className="transition-transform duration-300 ease-[var(--ease-signature)] group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1"
          />
        </p>
      </div>
    </Link>
  );
}
