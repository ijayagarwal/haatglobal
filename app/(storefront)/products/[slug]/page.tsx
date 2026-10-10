import { CaretDown, Star } from "@phosphor-icons/react/dist/ssr";
import { and, asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AmbassadorProductPanel } from "@/components/ambassadors/AmbassadorProductPanel";
import { GITagStampPopover } from "@/components/brand/GITagStampPopover";
import { TierBadge } from "@/components/brand/TierBadge";
import { ArtisanCard } from "@/components/buyer/product/ArtisanCard";
import { Breadcrumbs } from "@/components/buyer/product/Breadcrumbs";
import { BuyActions } from "@/components/buyer/product/BuyActions";
import { DeliveryReturns } from "@/components/buyer/product/DeliveryReturns";
import { MobileBuyBar } from "@/components/buyer/product/MobileBuyBar";
import { PriceMiss } from "@/components/buyer/product/PriceMiss";
import { PriceWithBreakdown } from "@/components/buyer/product/PriceWithBreakdown";
import { ProductGallery } from "@/components/buyer/product/ProductGallery";
import { ProductSpecs } from "@/components/buyer/product/ProductSpecs";
import { RelatedRow } from "@/components/buyer/product/RelatedRow";
import { ReviewSection } from "@/components/buyer/product/ReviewSection";
import { RfqRequestButton } from "@/components/buyer/product/RfqRequestButton";
import { ShareButton } from "@/components/buyer/product/ShareButton";
import type { VariantOption } from "@/components/buyer/product/VariantSelector";
import { recordAmbassadorClick } from "@/lib/ambassadors/clicks";
import { commissionBpsFor, getAmbassadorForUser } from "@/lib/ambassadors/queries";
import { earningsPerUnit, isValidAmbassadorCode } from "@/lib/ambassadors/rules";
import { getProfile } from "@/lib/auth/session";
import { findMoreFromSeller, findSimilarProducts } from "@/lib/buyer/related";
import { db } from "@/lib/db/client";
import {
  categories,
  productMedia,
  products,
  productVariants,
  sellerStories,
  sellers,
  users,
} from "@/lib/db/schema";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import { formatCurrency } from "@/lib/i18n/format";
import { resolveSupportedDestination } from "@/lib/preferences/country";
import { resolveCurrency } from "@/lib/preferences/currency";
import { deliveryEstimateFor } from "@/lib/pricing/delivery-estimate";
import { formatListPrice, formatShippingFrom } from "@/lib/pricing/display-price";
import { calculateLandedCost } from "@/lib/pricing/landed-cost";
import { effectiveSellerPrice } from "@/lib/pricing/markup";
import { shippingFromInrMinor } from "@/lib/pricing/shipping-from";
import {
  loadPublishedReviews,
  loadReviewAggregate,
  REVIEW_SORTS,
  type ReviewFilters,
  type ReviewSort,
} from "@/lib/reviews/query";
import { sellerDisplayName, sellerDisplayNameOrNull } from "@/lib/seller/display-name";
import { breadcrumbJsonLd, productJsonLd } from "@/lib/seo/json-ld";
import { getSettings } from "@/lib/settings";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { storyPublicUrl } from "@/lib/storage/story";
import { recordProductView } from "@/lib/view-history/record";
import { getWishlistProductIds } from "@/lib/wishlist/query";

type Params = Promise<{ slug: string }>;

/**
 * Public product detail page — Design System v2 §09 B-02 full layout.
 *
 *   ┌─────────────────────────────────────────┐
 *   │ Breadcrumbs                             │
 *   │ ┌─────────────────┬───────────────────┐ │
 *   │ │  Gallery        │  Sticky purchase  │ │
 *   │ │  (58%)          │  column (42%)     │ │
 *   │ │  vertical stack │   seller line     │ │
 *   │ │  on desktop;    │   title           │ │
 *   │ │  scroll-snap on │   GI / Tier / ERS │ │
 *   │ │  mobile         │   price           │ │
 *   │ │                 │   buy + save      │ │
 *   │ │                 │   description     │ │
 *   │ │                 │   delivery/return │ │
 *   │ │                 │   share           │ │
 *   │ └─────────────────┴───────────────────┘ │
 *   └─────────────────────────────────────────┘
 *
 * Below md the columns stack and a sticky <MobileBuyBar /> pins the price
 * + Bring-this-home CTA to the bottom of the viewport.
 *
 * Variant selectors, the artisan story card, "more from this seller", and
 * "you might also love" land in P3.C011-020. The shape on this page is
 * intentionally stable so each of those slots maps to a section without
 * restructuring the spine.
 */

async function loadProduct(slug: string) {
  const [row] = await db
    .select({
      // Explicit column list, NOT `product: products`. Selecting the whole
      // table dragged both pgvector columns (search_embedding 1536 dims +
      // image_embedding 512) into every page render for nothing, and it
      // coupled this page to every future column — a schema addition that
      // hadn't been migrated yet took the page down with a "column does not
      // exist" error even though nothing here reads that column.
      product: {
        id: products.id,
        slug: products.slug,
        sellerId: products.sellerId,
        titleEn: products.titleEn,
        descriptionEn: products.descriptionEn,
        basePriceInr: products.basePriceInr,
        // Server-only: used to tell a signed-in ambassador what a sale earns
        // them. Never rendered or passed to a client component.
        sellerPriceInr: products.sellerPriceInr,
        stockQty: products.stockQty,
        madeToOrder: products.madeToOrder,
        shipToCountryCodes: products.shipToCountryCodes,
        giTagCertified: products.giTagCertified,
        giTagRegion: products.giTagRegion,
        rfqEnabled: products.rfqEnabled,
        rfqMinQty: products.rfqMinQty,
        bulkOnly: products.bulkOnly,
        // Shown in the Details block, in the unit the seller measured in.
        weightG: products.weightG,
        weightValue: products.weightValue,
        weightUnit: products.weightUnit,
        lengthCm: products.lengthCm,
        widthCm: products.widthCm,
        heightCm: products.heightCm,
        dimensionUnit: products.dimensionUnit,
      },
      sellerName: users.name,
      sellerBusinessName: sellers.businessName,
      sellerTier: sellers.tier,
      sellerCity: sellers.city,
      sellerState: sellers.state,
      sellerStorySlug: sellerStories.slug,
      sellerBio: sellerStories.bio,
      sellerCraft: sellerStories.craft,
      sellerWorkshopPhotos: sellerStories.workshopPhotos,
      categorySlug: categories.slug,
      categoryNameEn: categories.nameEn,
      customCategory: products.customCategory,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .leftJoin(sellerStories, eq(sellerStories.sellerId, sellers.id))
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(and(eq(products.slug, slug), eq(products.status, "published")))
    .limit(1);
  return row;
}

async function loadVariants(productId: string): Promise<VariantOption[]> {
  const rows = await db
    .select({
      id: productVariants.id,
      label: productVariants.label,
      attributes: productVariants.attributes,
      priceDeltaInr: productVariants.priceDeltaInr,
      stock: productVariants.stock,
      available: productVariants.available,
    })
    .from(productVariants)
    .where(eq(productVariants.productId, productId))
    .orderBy(asc(productVariants.position));
  return rows;
}

async function loadPhotos(productId: string) {
  const rows = await db
    .select({
      storagePath: productMedia.storagePath,
      url: productMedia.url,
      alt: productMedia.alt,
    })
    .from(productMedia)
    .where(eq(productMedia.productId, productId))
    .orderBy(asc(productMedia.position));
  return rows.map((r) => ({
    url: r.url ?? productPhotoPublicUrl(r.storagePath),
    alt: r.alt ?? "",
  }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const row = await loadProduct(slug);
  if (!row) return { title: "Product" };
  const { product } = row;
  const photos = await loadPhotos(product.id);
  const hero = photos[0]?.url ?? null;
  const description = product.descriptionEn
    ? product.descriptionEn.slice(0, 200)
    : `Made in India by hand. One artisan, one workshop, one honest price.`;
  const canonical = `${siteInfo.url}/products/${product.slug}`;

  return {
    title: product.titleEn,
    description,
    alternates: { canonical },
    openGraph: {
      title: product.titleEn,
      description,
      url: canonical,
      type: "website",
      images: hero ? [{ url: hero, alt: product.titleEn }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: product.titleEn,
      description,
      images: hero ? [hero] : undefined,
    },
  };
}

export default async function PublicProductPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const row = await loadProduct(slug);
  if (!row) notFound();

  const { product, sellerName, sellerBusinessName, sellerTier, sellerStorySlug } = row;
  const profile = await getProfile();

  // Record this view in view_history (P5.C061). Fire-and-forget;
  // a recording miss must not hold up the page render.
  void recordProductView(profile?.id, product.id);

  // An ambassador link (?amb=CODE) — the proxy already set the attribution
  // cookie; count the visit for the ambassador's stats.
  const ambParam = typeof sp.amb === "string" ? sp.amb.trim().toUpperCase() : null;
  if (ambParam && isValidAmbassadorCode(ambParam)) {
    void recordAmbassadorClick({ code: ambParam, landingPath: `/products/${product.slug}` });
  }
  // The viewer IS an active ambassador → show what sharing this earns them.
  const viewerAmbassador = profile ? await getAmbassadorForUser(profile.id) : null;
  const ambassadorPanel =
    viewerAmbassador?.status === "active" && !product.bulkOnly && product.basePriceInr !== null
      ? await (async () => {
          const settings = await getSettings("ambassadors");
          if (!settings.enabled) return null;
          return {
            code: viewerAmbassador.code,
            earnInr: earningsPerUnit(
              effectiveSellerPrice(product.sellerPriceInr, product.basePriceInr) ?? 0,
              commissionBpsFor(viewerAmbassador, settings.commissionBps),
            ),
          };
        })()
      : null;

  // P5.C006-008: review sort + filters from URL params. Defaults to
  // helpful-sort with no filters; chips re-link with updated params.
  const reviewSort: ReviewSort = (REVIEW_SORTS as readonly string[]).includes(
    typeof sp.reviewSort === "string" ? sp.reviewSort : "",
  )
    ? (sp.reviewSort as ReviewSort)
    : "helpful";
  const reviewFilters: ReviewFilters = {
    withMedia: sp.withMedia === "1",
    recentOnly: sp.recentOnly === "1",
    fromCountry:
      typeof sp.fromCountry === "string" && /^[A-Z]{2}$/.test(sp.fromCountry)
        ? sp.fromCountry
        : undefined,
  };
  const [
    photos,
    variants,
    moreFromSeller,
    similarProducts,
    wishlistIds,
    buyerCurrency,
    buyerCountry,
    reviewAggregate,
    publishedReviews,
  ] = await Promise.all([
    loadPhotos(product.id),
    loadVariants(product.id),
    findMoreFromSeller(product.sellerId, product.id, 4),
    findSimilarProducts(product.id, 4),
    getWishlistProductIds(profile?.id ?? null),
    resolveCurrency(),
    resolveSupportedDestination(),
    loadReviewAggregate(product.id),
    loadPublishedReviews(product.id, {
      limit: 12,
      sort: reviewSort,
      filters: reviewFilters,
    }),
  ]);

  // Landed-cost engine: only quote when (a) the seller's product has the
  // facts the engine needs (weight + HS code) and (b) we know a supported
  // destination for the buyer. Otherwise PriceMiss renders the seller's
  // INR list price with the amber "Duties may apply at delivery" pill.
  // The pure orchestrator already encodes these checks — we just dispatch.
  // Note: variants aren't quoted on this page (no buyer-picked variantId
  // at SSR time); the variant-aware landed cost lands when the cart page
  // (P3.C041-045) brings the picked-variant context to a server boundary.
  const landed = buyerCountry
    ? await calculateLandedCost({
        productId: product.id,
        qty: 1,
        buyerCountry,
        buyerCurrency,
      })
    : null;
  const isAuthenticated = profile !== null;
  const initialSaved = wishlistIds.has(product.id);
  // No-variant products with finite ready stock at 0 are sold out. NULL
  // stockQty (legacy listings) and made-to-order pieces never sell out.
  const productSoldOut =
    variants.length === 0 &&
    !product.madeToOrder &&
    product.stockQty !== null &&
    product.stockQty <= 0;
  // Anything left to buy at all? (Structured data must not tell Google a
  // sold-out piece is in stock.) Variants carry their own stock.
  const purchasable =
    product.madeToOrder ||
    (variants.length > 0 ? variants.some((v) => v.available && v.stock > 0) : !productSoldOut);
  // The same delivery estimate checkout quotes, from the live rate card.
  const delivery = await deliveryEstimateFor(buyerCountry, product.madeToOrder);
  const reviewCount = reviewAggregate?.count ?? 0;
  const displaySellerName = sellerDisplayName({
    businessName: sellerBusinessName,
    personalName: sellerName,
  });
  const shareUrl = `${siteInfo.url}/products/${product.slug}`;
  const specsInput = {
    weightValue: product.weightValue,
    weightUnit: product.weightUnit,
    weightG: product.weightG,
    lengthCm: product.lengthCm,
    widthCm: product.widthCm,
    heightCm: product.heightCm,
    dimensionUnit: product.dimensionUnit,
    sellerCity: row.sellerCity ?? null,
    sellerState: row.sellerState ?? null,
  };
  const primaryPhotoUrl = photos[0]?.url ?? null;
  const workshopPortraitPath = row.sellerWorkshopPhotos?.[0]?.path ?? null;
  // Workshop photos store Supabase Storage PATHS (story/{sellerId}/...),
  // not URLs — convert via storyPublicUrl. Seed data carried full http(s)
  // URLs, which is why the old http-only check appeared to work in dev
  // but rendered every real seller's portrait blank in production.
  const portraitUrl = workshopPortraitPath
    ? /^https?:\/\//.test(workshopPortraitPath)
      ? workshopPortraitPath
      : storyPublicUrl(workshopPortraitPath)
    : null;

  // The ONE list price — identical to what the product card showed. The
  // landed quote is now only the "estimate your delivered total" drawer;
  // shipping/duty/tax get itemised on top at checkout. Legacy rows with
  // no price render an em dash, never a formatted zero.
  const formattedListPrice =
    product.basePriceInr !== null ? formatListPrice(product.basePriceInr, buyerCurrency) : "—";
  const shippingFrom = formatShippingFrom(buyerCurrency, await shippingFromInrMinor(buyerCountry));

  const trail = [
    { label: "Home", href: "/" },
    row.categorySlug && row.categoryNameEn
      ? { label: row.categoryNameEn, href: `/c/${row.categorySlug}` }
      : // Custom (seller-named) category — a plain crumb, no /c link since it
        // lives outside the curated taxonomy.
        row.customCategory
        ? { label: row.customCategory }
        : null,
    { label: product.titleEn },
  ].filter((x): x is { label: string; href?: string } => x !== null);

  // JSON-LD structured data — Plan P6.C048. The product payload
  // drives Google's rich-snippet (photo, price, rating); the
  // breadcrumb payload drives the trail Google may render
  // instead of the URL.
  const canonical = `${siteInfo.url}/products/${product.slug}`;
  // The offer price must equal the price visible on the page — the list
  // price in the resolved currency (what Google's crawler sees too).
  const priceMajor =
    convertInrMinor(product.basePriceInr ?? 0, buyerCurrency, staticFxSnapshot()) / 100;
  const priceCurrency = buyerCurrency;
  const productLd = productJsonLd({
    name: product.titleEn,
    description:
      product.descriptionEn ?? `Made in India by hand from ${sellerBusinessName ?? "the artisan"}.`,
    url: canonical,
    images: photos.map((p) => p.url).slice(0, 6),
    currency: priceCurrency,
    price: priceMajor,
    inStock: purchasable,
    brandName: sellerDisplayNameOrNull({
      businessName: sellerBusinessName,
      personalName: sellerName,
    }),
    rating:
      reviewAggregate && reviewAggregate.count > 0
        ? { ratingValue: reviewAggregate.avg, reviewCount: reviewAggregate.count }
        : null,
    sku: product.id,
  });
  const breadcrumbLd = breadcrumbJsonLd(
    trail.map((c) => ({
      name: c.label,
      url: c.href ? `${siteInfo.url}${c.href}` : canonical,
    })),
  );

  return (
    <article className="mx-auto max-w-[1280px] px-6 pt-8 pb-mobile-bar md:px-8 md:py-14 md:pb-16">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD payload built from typed input via lib/seo/json-ld
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productLd) }}
      />
      {breadcrumbLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD payload built from typed input via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
        />
      )}
      <Breadcrumbs items={trail} />

      <div className="grid gap-6 md:grid-cols-[minmax(0,58fr)_minmax(0,42fr)] md:gap-12">
        {/* Left column: gallery + (desktop) the description right under it —
            it fills the space beside the pinned buy box instead of leaving a
            dead gap and pushing the description below the whole grid. */}
        <div className="min-w-0">
          <ProductGallery photos={photos} productTitle={product.titleEn} />
          {product.descriptionEn && (
            <section
              id="description"
              // scroll-mt clears the sticky 64px BuyerNav so the anchor jump
              // lands with the heading visible, not tucked under the nav.
              className="border-mist mt-10 hidden scroll-mt-24 border-t pt-8 md:block"
            >
              <h2 className="text-label text-stone mb-4 uppercase tracking-[2px]">
                About this piece
              </h2>
              <p className="text-body text-ink leading-relaxed whitespace-pre-line break-words">
                {product.descriptionEn}
              </p>
            </section>
          )}
          <ProductSpecs input={specsInput} className="mt-8 hidden md:block" />
        </div>

        {/*
         * Purchase column — sticky on desktop, stacked on mobile.
         * min-w-0 is critical: as a grid child it would otherwise default
         * to min-width:auto and expand to its widest content, blowing the
         * row out past the viewport on mobile and clipping titles +
         * descriptions. With min-w-0 the column collapses to the track
         * width and the H1 / description / etc. wrap correctly inside it.
         */}
        {/*
         * md:top-20 (not the house md:top-6): BuyerNav is sticky, opaque,
         * and 64px tall — top-6 would tuck the seller line + title under
         * it while pinned. 80px clears the nav with breathing room.
         *
         * The description does NOT live in this column on desktop (it's
         * md:hidden below): a sticky element taller than the viewport
         * freezes and clips its overflow until the photo column runs out,
         * which made the description unreachable while photos scrolled.
         * Keeping the sticky unit to seller/title/price/buy/delivery keeps
         * it shorter than the viewport, so it pins cleanly.
         */}
        <div className="min-w-0 md:sticky md:top-20 md:self-start">
          <p className="text-label text-stone mb-3 uppercase tracking-[2px]">
            {sellerStorySlug ? (
              <Link
                href={`/sellers/${sellerStorySlug}`}
                className="text-stone hover:text-ink underline-offset-4 hover:underline"
              >
                {displaySellerName}
              </Link>
            ) : (
              displaySellerName
            )}
            {row.sellerCity && (
              <span className="text-stone/70">
                {" · "}
                {row.sellerCity}
                {row.sellerState ? `, ${row.sellerState}` : ""}
              </span>
            )}
          </p>

          {/*
           * Title sizing: text-h2 on mobile (~32px, fits one or two
           * comfortable lines on a 360-414px viewport) → scales up to
           * text-display on md+. Previously `text-display` everywhere
           * made the title eat half the mobile screen.
           */}
          <h1
            className={`font-serif text-h2 text-ink mb-4 break-words hyphens-auto leading-[1.1] tracking-[-0.5px] md:mb-5 ${
              // Long titles step down a size on desktop so the price and the
              // buy button stay above the fold on a laptop.
              product.titleEn.length > 70
                ? "md:text-h1 md:leading-[1.1]"
                : "md:text-display md:leading-[1.05] md:tracking-[-1px]"
            }`}
          >
            {product.titleEn}
          </h1>

          {reviewCount > 0 && reviewAggregate && (
            <a
              href="#reviews"
              className="text-body-sm text-ink mb-4 inline-flex items-center gap-1.5 underline-offset-4 hover:underline"
            >
              <Star size={14} weight="fill" className="text-ink" aria-hidden />
              <span className="tabular-nums">{reviewAggregate.avg.toFixed(1)}</span>
              <span className="text-stone">
                · {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
              </span>
            </a>
          )}

          {/* Export Readiness Score is a seller-side improvement metric and
              is intentionally not shown to buyers — only the tier + GI stamp
              read as trust signals here. */}
          <div className="mb-6 flex flex-wrap items-center gap-2">
            <TierBadge tier={sellerTier} />
            {product.giTagCertified && product.giTagRegion && (
              <GITagStampPopover region={product.giTagRegion} />
            )}
          </div>

          {landed?.ok ? (
            <PriceWithBreakdown
              quote={landed.quote}
              formattedListPrice={formattedListPrice}
              shippingFrom={shippingFrom}
            />
          ) : (
            <PriceMiss
              formattedListPrice={formattedListPrice}
              shippingFrom={shippingFrom}
              miss={
                landed?.ok === false
                  ? landed.miss
                  : {
                      reason: "unsupported_destination",
                      message:
                        "We can't estimate duties + taxes for your country yet — they may apply at delivery.",
                    }
              }
            />
          )}

          {/* Desktop path to the description while the buy box is pinned.
              Lives up here (not below the delivery card) so it's never
              clipped on short laptop viewports when variants stretch the
              column. */}
          {product.descriptionEn && (
            <a
              href="#description"
              className="text-body-sm text-ink mt-4 hidden items-center gap-1.5 underline-offset-4 hover:underline md:inline-flex"
            >
              Read about this piece
              <CaretDown size={12} weight="bold" aria-hidden />
            </a>
          )}

          {/* Wholesale-only listings skip the single-order path entirely —
              this seller takes bulk quotes, not retail add-to-cart. The RFQ
              button below becomes the sole call to action; the desktop +
              mobile buy bars are suppressed. */}
          {product.bulkOnly ? (
            <div className="border-mist bg-bone-d rounded-card mt-8 border p-5">
              <p className="text-label text-stone mb-1 uppercase tracking-[2px]">
                Bulk orders only
              </p>
              <p className="text-body-sm text-stone">
                {product.rfqMinQty
                  ? `This seller takes wholesale orders from ${product.rfqMinQty} units. Request a quote below.`
                  : "This seller takes wholesale orders only. Request a quote below."}
              </p>
            </div>
          ) : (
            <div id="buy-actions" className="mt-8">
              <BuyActions
                snapshot={{
                  productId: product.id,
                  sellerId: product.sellerId,
                  productTitle: product.titleEn,
                  productSlug: product.slug ?? "",
                  basePriceInr: product.basePriceInr,
                  primaryPhotoUrl,
                }}
                variants={variants}
                initialSaved={initialSaved}
                isAuthenticated={isAuthenticated}
                productSoldOut={productSoldOut}
              />
              {product.madeToOrder && (
                <p className="text-caption text-stone mt-3">
                  Made to order — crafted after you order, no stock limit.
                </p>
              )}
            </div>
          )}

          {product.rfqEnabled && (
            <div className="mt-4">
              <RfqRequestButton
                productId={product.id}
                productTitle={product.titleEn}
                minQty={product.rfqMinQty}
                isAuthenticated={isAuthenticated}
              />
            </div>
          )}

          <DeliveryReturns shipToCountries={product.shipToCountryCodes} delivery={delivery} />

          {/* Mobile keeps the description in reading order right here; on
              desktop it moves to the full-width section below the grid so
              the sticky buy box stays shorter than the viewport (the
              anchor link next to the price is the desktop path). */}
          {product.descriptionEn && (
            <p className="text-body text-ink mt-8 leading-relaxed whitespace-pre-line break-words md:hidden">
              {product.descriptionEn}
            </p>
          )}
          <ProductSpecs input={specsInput} className="mt-8 md:hidden" />

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <ShareButton url={shareUrl} title={product.titleEn} />
          </div>

          {ambassadorPanel && (
            <AmbassadorProductPanel
              productId={product.id}
              title={product.titleEn}
              shareUrl={`${shareUrl}?amb=${ambassadorPanel.code}`}
              earnLabel={formatCurrency(
                convertInrMinor(ambassadorPanel.earnInr, buyerCurrency, staticFxSnapshot()),
                buyerCurrency,
                { fromMinor: true },
              )}
            />
          )}
        </div>
      </div>

      <ArtisanCard
        input={{
          sellerName: displaySellerName,
          sellerCraft: row.sellerCraft ?? null,
          sellerCity: row.sellerCity ?? null,
          sellerState: row.sellerState ?? null,
          sellerTier,
          sellerBio: row.sellerBio ?? null,
          storySlug: sellerStorySlug ?? null,
          portraitUrl,
        }}
      />

      <RelatedRow
        items={moreFromSeller}
        headline={`More from ${displaySellerName}`}
        caption={
          row.sellerCraft
            ? `Other pieces from ${displaySellerName}'s ${row.sellerCraft.toLowerCase()}.`
            : undefined
        }
        wishlistIds={wishlistIds}
        isAuthenticated={isAuthenticated}
        displayCurrency={buyerCurrency}
      />

      <ReviewSection
        productSlug={product.slug ?? slug}
        aggregate={reviewAggregate}
        reviews={publishedReviews}
        currentSort={reviewSort}
        currentFilters={reviewFilters}
      />

      <RelatedRow
        items={similarProducts}
        headline="You might also love"
        caption="Picked by the same threads of craft, region, and material."
        wishlistIds={wishlistIds}
        isAuthenticated={isAuthenticated}
        displayCurrency={buyerCurrency}
      />

      {/* No mobile add-to-cart bar for wholesale-only listings — the RFQ
          button in the buy column is the only path. */}
      {!product.bulkOnly && (
        <MobileBuyBar
          productId={product.id}
          sellerId={product.sellerId}
          productTitle={product.titleEn}
          productSlug={product.slug ?? ""}
          basePriceInr={product.basePriceInr}
          primaryPhotoUrl={primaryPhotoUrl}
          formattedPrice={formattedListPrice}
          hasVariants={variants.length > 0}
          soldOut={productSoldOut}
        />
      )}
    </article>
  );
}
