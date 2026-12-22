import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Image from "next/image";
import Link from "next/link";
import { GITagStamp } from "@/components/brand/GITagStamp";
import { CollectionMosaic } from "@/components/buyer/collections/CollectionMosaic";
import { RowCta } from "@/components/buyer/home/RowCta";
import { ProductCard, type ProductCardItem } from "@/components/buyer/product/ProductCard";
import type { Currency } from "@/lib/fx/types";
import { t } from "@/lib/i18n/t";

/**
 * <CollectionsIndexView /> — everything /collections renders, given the data.
 * The page (app/(storefront)/collections/page.tsx) does the queries; this
 * file is presentation only, so the layout can be checked with fixtures.
 *
 *   1. The featured edit leads as a magazine spread: copy on paper beside a
 *      mosaic of the pieces inside it.
 *   2. Directly under it, a row of those pieces as real product cards, so a
 *      buyer can shop without a second click — the index used to be all
 *      covers and no product.
 *   3. Any other live collections, laid out for how many there are: one
 *      gets a wide card, two share a row, three or more go 3-up. (A single
 *      card in a 3-column grid left two-thirds of the row empty.)
 *   4. Collections with nothing published yet are named in a quiet "being
 *      curated" list instead of getting a card. A card promised "6 pieces"
 *      over a placeholder sky and opened onto an empty page, because the
 *      count included unpublished products.
 */

export const GI_SLUG = "gi-treasures";

export type CollectionRow = {
  id: string;
  slug: string;
  nameEn: string;
  kicker: string | null;
  introEn: string | null;
  heroImageUrl: string | null;
  heroOverlayTint: string | null;
  isFeatured: boolean;
  /** Published pieces only — the number the collection's own page will show. */
  productCount: number;
};

export function CollectionsIndexView({
  featured,
  rest,
  curating,
  thumbsBySlug,
  preview,
  wishlistIds,
  isAuthenticated,
  displayCurrency,
}: {
  featured: CollectionRow | null;
  rest: CollectionRow[];
  curating: CollectionRow[];
  thumbsBySlug: Map<string, string[]>;
  preview: ProductCardItem[];
  wishlistIds: Set<string>;
  isAuthenticated: boolean;
  displayCurrency: Currency;
}) {
  const featuredThumbs = featured ? (thumbsBySlug.get(featured.slug) ?? []) : [];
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

      {!featured ? (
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
        <div className="flex flex-col gap-14 md:gap-20">
          {featured && (
            <div>
              <FeaturedCard row={featured} thumbs={featuredThumbs} />
              <InsideTheEdit
                row={featured}
                items={preview}
                wishlistIds={wishlistIds}
                isAuthenticated={isAuthenticated}
                displayCurrency={displayCurrency}
              />
            </div>
          )}

          {rest.length > 0 && (
            <section aria-labelledby="more-collections">
              <h2
                id="more-collections"
                className="text-label text-stone mb-5 uppercase tracking-[2px]"
              >
                {t("collections.moreKicker")}
              </h2>
              {rest.length === 1 ? (
                <CollectionCard row={rest[0]} thumbs={thumbsBySlug.get(rest[0].slug) ?? []} wide />
              ) : (
                <ul
                  className={`grid grid-cols-1 gap-6 sm:grid-cols-2 ${rest.length >= 3 ? "lg:grid-cols-3" : ""}`}
                >
                  {rest.map((c) => (
                    <li key={c.slug}>
                      <CollectionCard row={c} thumbs={thumbsBySlug.get(c.slug) ?? []} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      {curating.length > 0 && (
        <section
          aria-labelledby="being-curated"
          className="border-mist mt-14 border-t pt-8 md:mt-20"
        >
          <h2 id="being-curated" className="text-label text-stone mb-5 uppercase tracking-[2px]">
            {t("collections.curatingKicker")}
          </h2>
          <ul className="grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {curating.map((c) => (
              <li key={c.slug}>
                <p className="font-serif text-h4 text-ink leading-snug">{c.nameEn}</p>
                {c.kicker && <p className="text-body-sm text-stone mt-0.5">{c.kicker}</p>}
              </li>
            ))}
          </ul>
          <p className="text-caption text-stone mt-5">{t("collections.curatingNote")}</p>
        </section>
      )}

      {featured && (
        <aside className="bg-bone-d rounded-card mt-14 flex flex-col gap-6 px-6 py-8 md:mt-20 md:flex-row md:items-center md:justify-between md:px-10 md:py-10">
          <div className="max-w-xl">
            <p className="font-serif text-h3 text-ink leading-tight">
              {t("collections.closingHeadline")}
            </p>
            <p className="text-body text-stone mt-2 leading-relaxed">
              {t("collections.closingBody")}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <RowCta href="/c" label={t("collections.browseCategories")} variant="inline" />
            <Link
              href="/stories"
              className="text-body-sm text-ink hover:text-madder inline-flex min-h-11 items-center justify-center px-2 font-medium underline underline-offset-4"
            >
              {t("collections.meetMakers")}
            </Link>
          </div>
        </aside>
      )}
    </main>
  );
}

/**
 * The featured edit — a magazine spread, not a banner. Editorial text sits on
 * paper beside a mosaic of the actual pieces.
 *
 * Cover rule (both card kinds): the pieces inside the collection win over
 * `heroImageUrl`. The hero slots held placeholder stock (a sky) that said
 * nothing about the edit; the stored hero is only a fallback now.
 *
 * GI Treasures carries ONE brass stamp. The region-by-region stamps tried
 * here before were long, repeated, and showed the raw seller spellings —
 * the region belongs on each piece's own card, where the stamp already is.
 */
function FeaturedCard({ row, thumbs }: { row: CollectionRow; thumbs: string[] }) {
  const tint = row.heroOverlayTint ?? "var(--color-bone-d)";
  const isGi = row.slug === GI_SLUG;
  return (
    <Link
      href={`/collections/${row.slug}`}
      aria-label={`Open the ${row.nameEn} collection`}
      className="group border-mist rounded-card bg-paper hover:border-ink block overflow-hidden border transition-colors duration-300 ease-[var(--ease-signature)]"
    >
      <div className="grid md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        {/* Text panel leads on desktop; on mobile the imagery goes first so
            the page opens on photography rather than a wall of type. */}
        <div className="order-2 flex flex-col p-6 sm:p-8 md:order-1 md:justify-center md:p-12">
          <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2">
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
            <p className="text-body text-stone mt-4 max-w-[52ch] leading-relaxed md:line-clamp-6">
              {row.introEn}
            </p>
          )}

          <div className="border-mist mt-8 flex flex-wrap items-center justify-between gap-4 border-t pt-5 md:mt-10">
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
              {pieceCount(row.productCount)}
            </span>
          </div>
        </div>

        <div className="relative order-1 aspect-[4/3] md:order-2 md:aspect-auto md:min-h-[480px]">
          <CollectionCover
            row={row}
            thumbs={thumbs}
            tint={tint}
            priority
            heroSizes="(min-width: 768px) 55vw, 100vw"
            mosaicSizes="(min-width: 768px) 28vw, 50vw"
          />
        </div>
      </div>
    </Link>
  );
}

/**
 * A first handful of the featured edit as real product cards — price, maker
 * and GI mark included — with the way into the whole collection.
 */
function InsideTheEdit({
  row,
  items,
  wishlistIds,
  isAuthenticated,
  displayCurrency,
}: {
  row: CollectionRow;
  items: ProductCardItem[];
  wishlistIds: Set<string>;
  isAuthenticated: boolean;
  displayCurrency: Currency;
}) {
  if (items.length === 0) return null;
  const href = `/collections/${row.slug}`;
  const seeAll =
    row.productCount === 1
      ? t("collections.seeOne")
      : t("collections.seeAll", { count: row.productCount });
  return (
    <section aria-labelledby="inside-the-edit" className="mt-10 md:mt-12">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-label text-stone mb-2 uppercase tracking-[2px]">
            {t("collections.insideKicker")}
          </p>
          <h2 id="inside-the-edit" className="font-serif text-h3 text-ink leading-tight">
            {t("collections.insideHeadline", { name: row.nameEn })}
          </h2>
        </div>
        {row.productCount > items.length && (
          // RowCta sets its own display, which beats a `hidden` passed in —
          // so the desktop copy is hidden by a wrapper instead.
          <div className="hidden md:block">
            <RowCta href={href} label={seeAll} variant="inline" />
          </div>
        )}
      </header>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-6 sm:gap-y-6 lg:grid-cols-4">
        {items.map((item) => (
          <li key={item.id}>
            <ProductCard
              item={item}
              initialSaved={wishlistIds.has(item.id)}
              isAuthenticated={isAuthenticated}
              displayCurrency={displayCurrency}
            />
          </li>
        ))}
      </ul>
      {row.productCount > items.length && (
        <RowCta href={href} label={seeAll} className="mt-6 md:hidden" />
      )}
    </section>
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

/**
 * A secondary collection. `wide` lays the card out horizontally — used when
 * it's the only other collection, so it spans the row instead of sitting in
 * a third of it.
 */
function CollectionCard({
  row,
  thumbs,
  wide = false,
}: {
  row: CollectionRow;
  thumbs: string[];
  wide?: boolean;
}) {
  const tint = row.heroOverlayTint ?? "var(--color-bone-d)";
  const isGi = row.slug === GI_SLUG;
  return (
    <Link
      href={`/collections/${row.slug}`}
      aria-label={`Open the ${row.nameEn} collection`}
      className={`group border-mist bg-paper rounded-card hover:border-ink flex h-full flex-col overflow-hidden border transition-colors duration-300 ease-[var(--ease-signature)] ${
        wide ? "md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]" : ""
      }`}
    >
      {/* 4:3 keeps the mosaic tiles close to a product's own proportions. */}
      <div
        className={`border-mist relative aspect-[4/3] overflow-hidden border-b ${
          wide ? "md:border-e md:border-b-0" : ""
        }`}
      >
        <CollectionCover
          row={row}
          thumbs={thumbs}
          tint={tint}
          heroSizes={
            wide
              ? "(min-width: 768px) 45vw, 100vw"
              : "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          }
          mosaicSizes={wide ? "(min-width: 768px) 23vw, 50vw" : undefined}
        />
      </div>

      <div className={`flex flex-1 flex-col p-5 ${wide ? "md:justify-center md:p-10" : ""}`}>
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          {isGi && <GITagStamp size="sm" compact />}
          <p className="text-label text-stone uppercase tracking-[1.5px]">
            {row.kicker ?? t("collections.fallbackKicker")}
          </p>
        </div>
        <h3
          className={`font-serif text-ink group-hover:text-madder leading-tight transition-colors duration-300 ${
            wide ? "text-h2" : "text-h3"
          }`}
        >
          {row.nameEn}
        </h3>
        {row.introEn && (
          <p
            className={`text-stone mt-2 leading-relaxed ${
              wide ? "text-body line-clamp-4" : "text-body-sm line-clamp-2"
            }`}
          >
            {row.introEn}
          </p>
        )}
        <div
          className={`flex items-center justify-between gap-4 pt-5 ${wide ? "md:mt-6" : "mt-auto"}`}
        >
          <span className="text-body-sm text-ink inline-flex items-center gap-1.5 font-medium">
            Explore
            <ArrowRight
              size={14}
              weight="bold"
              aria-hidden
              className="transition-transform duration-300 ease-[var(--ease-signature)] group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1"
            />
          </span>
          <span className="text-caption text-stone tabular-nums">
            {pieceCount(row.productCount)}
          </span>
        </div>
      </div>
    </Link>
  );
}

function pieceCount(n: number): string {
  return n === 1 ? t("browse.onePiece") : t("browse.pieces", { count: n });
}
