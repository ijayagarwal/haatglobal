import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { and, asc, desc, eq, isNotNull, lte, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { GITagStamp } from "@/components/brand/GITagStamp";
import { CollectionMosaic } from "@/components/buyer/collections/CollectionMosaic";
import { db } from "@/lib/db/client";
import { collectionProducts, collections, productMedia, products } from "@/lib/db/schema";
import { t } from "@/lib/i18n/t";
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

/** GI Treasures has no curated list — it is every GI-certified published piece. */
const GI_SLUG = "gi-treasures";
/** How many region stamps the GI card shows before folding the rest into "+N". */
const GI_REGION_LIMIT = 6;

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

  // GI Treasures is resolved dynamically on its own page (every published
  // GI-certified piece), so its count, cover and regions must come from the
  // same source here — the curated join above undercounts it and leaves the
  // card on a stock photo with nothing from the collection in it.
  let giRegions: string[] = [];
  if (rows.some((r) => r.slug === GI_SLUG)) {
    const giRows = await db
      .select({
        id: products.id,
        region: products.giTagRegion,
        url: productMedia.url,
        storagePath: productMedia.storagePath,
      })
      .from(products)
      .leftJoin(
        productMedia,
        and(eq(productMedia.productId, products.id), eq(productMedia.isPrimary, true)),
      )
      .where(and(eq(products.status, "published"), eq(products.giTagCertified, true)))
      .orderBy(desc(products.exportReadinessScore), desc(products.publishedAt));

    const giThumbs: string[] = [];
    const regionCounts = new Map<string, number>();
    const seenRegionPhoto = new Set<string>();
    // Lead the mosaic with one piece per region, so the cover shows the
    // range of the edit rather than four shots of the same silk.
    const spillover: string[] = [];
    // The photo join can repeat a product if it has more than one primary
    // row; count each piece once.
    const seenProducts = new Set<string>();
    for (const g of giRows) {
      if (seenProducts.has(g.id)) continue;
      seenProducts.add(g.id);
      const region = g.region?.trim() || null;
      if (region) regionCounts.set(region, (regionCounts.get(region) ?? 0) + 1);
      const photo = g.url ?? (g.storagePath ? productPhotoPublicUrl(g.storagePath) : null);
      if (!photo) continue;
      const key = region ?? photo;
      if (!seenRegionPhoto.has(key)) {
        seenRegionPhoto.add(key);
        giThumbs.push(photo);
      } else {
        spillover.push(photo);
      }
    }
    thumbsBySlug.set(GI_SLUG, [...giThumbs, ...spillover].slice(0, 4));
    giRegions = [...regionCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([r]) => r);
    for (const r of rows) {
      if (r.slug === GI_SLUG) r.productCount = seenProducts.size;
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
            <FeaturedCard
              row={featured}
              thumbs={thumbsBySlug.get(featured.slug) ?? []}
              giRegions={featured.slug === GI_SLUG ? giRegions : []}
            />
          )}

          {/* Tighter gutters than the old layout: the cards are bordered
              objects now, so they hold their own edges and don't need a
              10-unit trench between rows to read as separate. */}
          {rest.length > 0 && (
            <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {rest.map((c) => (
                <li key={c.slug}>
                  <CollectionCard
                    row={c}
                    thumbs={thumbsBySlug.get(c.slug) ?? []}
                    giRegions={c.slug === GI_SLUG ? giRegions : []}
                  />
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
 * paper beside a mosaic of the actual pieces.
 *
 * Cover rule (both card kinds): the pieces inside the collection win over
 * `heroImageUrl`. The hero slots were filled with placeholder stock (a sky)
 * that said nothing about the edit; the stored hero is now only a fallback
 * for a collection with no published photos yet.
 */
function FeaturedCard({
  row,
  thumbs,
  giRegions,
}: {
  row: CollectionRow;
  thumbs: string[];
  giRegions: string[];
}) {
  const tint = row.heroOverlayTint ?? "var(--color-bone-d)";
  const isGi = row.slug === GI_SLUG;
  const shownRegions = giRegions.slice(0, GI_REGION_LIMIT);
  const moreRegions = giRegions.length - shownRegions.length;
  return (
    <Link
      href={`/collections/${row.slug}`}
      aria-label={`Open the ${row.nameEn} collection`}
      className="group border-mist rounded-card bg-paper hover:border-ink block overflow-hidden border transition-colors duration-300 ease-[var(--ease-signature)]"
    >
      <div className="grid md:grid-cols-[minmax(0,46fr)_minmax(0,54fr)]">
        {/* Text panel leads on desktop; on mobile the imagery goes first so
            the page opens on photography rather than a wall of type. */}
        <div className="order-2 flex flex-col justify-center p-6 sm:p-8 md:order-1 md:p-12">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            {isGi ? (
              <GITagStamp size="sm" />
            ) : (
              <span className="text-label text-stone uppercase tracking-[2px]">
                {t("collections.featured")}
              </span>
            )}
            <span className="text-label text-stone uppercase tracking-[2px]">
              {row.kicker ?? t("collections.fallbackKicker")}
            </span>
          </div>
          <h2 className="font-serif text-h1 text-ink leading-[1.05] tracking-[-0.5px] transition-colors duration-300 group-hover:text-madder">
            {row.nameEn}
          </h2>
          {row.introEn && (
            <p className="text-body text-stone mt-4 max-w-[52ch] leading-relaxed md:line-clamp-5">
              {row.introEn}
            </p>
          )}

          {/* The regions this edit actually spans — each one a real GI
              registration, so the brass stamp is the honest mark for it. */}
          {isGi && shownRegions.length > 0 && (
            <div className="mt-6">
              <p className="text-caption text-stone mb-2.5 uppercase tracking-[1.5px]">
                {t("collections.registeredOrigins")}
              </p>
              <ul className="flex flex-wrap gap-2">
                {shownRegions.map((r) => (
                  <li key={r}>
                    <GITagStamp region={r} size="sm" />
                  </li>
                ))}
                {moreRegions > 0 && (
                  <li className="text-caption text-stone inline-flex items-center px-1">
                    {t("collections.moreRegions", { count: moreRegions })}
                  </li>
                )}
              </ul>
            </div>
          )}

          <div className="border-mist mt-8 flex flex-wrap items-center justify-between gap-4 border-t pt-5">
            <span className="text-body-sm text-ink inline-flex items-center gap-2 font-medium">
              Explore the edit
              <ArrowRight
                size={16}
                weight="bold"
                aria-hidden
                className="transition-transform duration-300 ease-[var(--ease-signature)] group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1"
              />
            </span>
            <span className="text-caption text-stone tabular-nums">
              {row.productCount === 1
                ? t("browse.onePiece")
                : t("browse.pieces", { count: row.productCount })}
              {isGi &&
                giRegions.length > 0 &&
                ` · ${giRegions.length === 1 ? t("collections.oneRegion") : t("collections.regions", { count: giRegions.length })}`}
            </span>
          </div>
        </div>

        <div className="relative order-1 aspect-[4/3] md:order-2 md:aspect-auto md:min-h-[460px]">
          <CollectionCover
            row={row}
            thumbs={thumbs}
            tint={tint}
            priority
            heroSizes="(min-width: 768px) 54vw, 100vw"
            mosaicSizes="(min-width: 768px) 27vw, 50vw"
          />
        </div>
      </div>
    </Link>
  );
}

/** Pieces first; the stored hero photo only when there are none to show. */
function CollectionCover({
  row,
  thumbs,
  tint,
  priority = false,
  heroSizes,
  mosaicSizes,
}: {
  row: CollectionRow;
  thumbs: string[];
  tint: string;
  priority?: boolean;
  heroSizes: string;
  mosaicSizes?: string;
}) {
  if (thumbs.length === 0 && row.heroImageUrl) {
    return (
      <Image
        src={row.heroImageUrl}
        alt=""
        aria-hidden
        fill
        priority={priority}
        sizes={heroSizes}
        className="object-cover transition-transform duration-500 ease-[var(--ease-signature)] group-hover:scale-[1.03]"
      />
    );
  }
  return (
    <CollectionMosaic
      photos={thumbs}
      name={row.nameEn}
      tint={tint}
      priority={priority}
      sizes={mosaicSizes}
    />
  );
}

function CollectionCard({
  row,
  thumbs,
  giRegions,
}: {
  row: CollectionRow;
  thumbs: string[];
  giRegions: string[];
}) {
  const tint = row.heroOverlayTint ?? "var(--color-bone-d)";
  const isGi = row.slug === GI_SLUG;
  return (
    <Link
      href={`/collections/${row.slug}`}
      aria-label={`Open the ${row.nameEn} collection`}
      className="group border-mist bg-paper rounded-card hover:border-ink flex h-full flex-col overflow-hidden border transition-colors duration-300 ease-[var(--ease-signature)]"
    >
      {/* 4:3 keeps the mosaic tiles close to a product's own proportions;
          16:9 sliced every piece in half. */}
      <div className="border-mist relative aspect-[4/3] overflow-hidden border-b">
        <CollectionCover
          row={row}
          thumbs={thumbs}
          tint={tint}
          heroSizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
        />
        <span className="bg-paper/90 text-ink text-caption absolute end-3 top-3 rounded-pill px-2.5 py-0.5 font-medium backdrop-blur-sm">
          {row.productCount} {row.productCount === 1 ? "piece" : "pieces"}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          {isGi && <GITagStamp size="sm" compact />}
          <p className="text-label text-stone uppercase tracking-[1.5px]">
            {row.kicker ?? t("collections.fallbackKicker")}
          </p>
        </div>
        <h3 className="font-serif text-h3 text-ink group-hover:text-madder leading-tight transition-colors duration-300">
          {row.nameEn}
        </h3>
        {row.introEn && (
          <p className="text-body-sm text-stone mt-2 line-clamp-2 leading-relaxed">{row.introEn}</p>
        )}
        {isGi && giRegions.length > 0 && (
          <p className="text-caption text-stone mt-2 line-clamp-1">
            {giRegions.slice(0, 3).join(" · ")}
            {giRegions.length > 3 && ` +${giRegions.length - 3}`}
          </p>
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
