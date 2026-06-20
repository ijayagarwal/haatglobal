import Image from "next/image";
import Link from "next/link";
import { ExportReadinessScore } from "@/components/brand/ExportReadinessScore";
import { GITagStamp } from "@/components/brand/GITagStamp";
import { TierBadge } from "@/components/brand/TierBadge";
import { QuickAddButton } from "@/components/buyer/product/QuickAddButton";
import { WishlistButton } from "@/components/buyer/wishlist/WishlistButton";
import type { Product } from "@/lib/db/schema";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import type { Currency } from "@/lib/fx/types";
import { formatCurrency } from "@/lib/i18n/format";
import { computeExportReadinessScore, ersBreakdownForUi } from "@/lib/listing/export-readiness";

/**
 * <ProductCard /> — editorial buyer-facing card for a published listing.
 *
 * Used by category grids and (later) artisan story "more from this seller"
 * rows. The shape is one focal photo (4:5), Fraunces title, seller line
 * underneath, INR price, GI Tag stamp inline when certified, and the small
 * tier badge + ERS pill on the trust line.
 *
 * The card is the link. The buyer arrives at `/products/{slug}` from any
 * surface (search, category, recommendations) by clicking the photo or
 * title — there's no separate "View" CTA. The hover/focus state lifts the
 * title to madder per the Design System §07 cards spec.
 *
 * Price: rendered in INR at this stage. Phase 3.C036 wires the buyer's
 * currency + landed cost; `<PriceBlock />` then replaces this formatter.
 */

export type ProductCardItem = {
  id: string;
  slug: string;
  titleEn: string;
  basePriceInr: Product["basePriceInr"];
  giTagCertified: boolean;
  giTagRegion: Product["giTagRegion"];
  exportReadinessScore: Product["exportReadinessScore"];
  sellerTier: "new" | "verified" | "trade";
  sellerName: string;
  sellerLocation: string | null;
  primaryPhoto: { url: string; alt: string } | null;
};

export function ProductCard({
  item,
  initialSaved = false,
  isAuthenticated = false,
  priority = false,
  displayCurrency = "INR",
}: {
  item: ProductCardItem;
  initialSaved?: boolean;
  isAuthenticated?: boolean;
  /**
   * P6.C024 — set on above-the-fold cards (homepage top row,
   * category-page first row) so next/image preloads the AVIF.
   * Default false → lazy load.
   */
  priority?: boolean;
  /**
   * Buyer's chosen currency (from the nav picker). The card converts the
   * INR list price at the current FX snapshot so a USD buyer browsing the
   * homepage sees "$25" rather than "₹2,100". Defaults to INR for callers
   * that haven't resolved a preference.
   */
  displayCurrency?: Currency;
}) {
  const href = `/products/${item.slug}`;
  // basePriceInr is paise (minor units). Convert to the buyer's currency
  // at the static FX snapshot, then format — fromMinor divides by 100.
  const price =
    item.basePriceInr !== null
      ? formatCurrency(
          convertInrMinor(item.basePriceInr, displayCurrency, staticFxSnapshot()),
          displayCurrency,
          { fromMinor: true },
        )
      : null;

  return (
    <article className="group flex flex-col">
      <div className="border-mist bg-paper rounded-card relative mb-4 aspect-[4/5] overflow-hidden border">
        <Link href={href} className="relative block h-full w-full">
          {item.primaryPhoto ? (
            <Image
              src={item.primaryPhoto.url}
              alt={item.primaryPhoto.alt}
              fill
              priority={priority}
              sizes="(min-width: 1024px) 33vw, 50vw"
              className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="bg-bone-d flex h-full w-full items-center justify-center">
              <span className="text-stone text-caption">No photo</span>
            </div>
          )}
        </Link>
        <WishlistButton
          productId={item.id}
          productTitle={item.titleEn}
          initialSaved={initialSaved}
          isAuthenticated={isAuthenticated}
          variant="overlay"
        />
      </div>

      <p className="text-caption text-stone mb-1.5 uppercase tracking-[1.5px]">
        {item.sellerName}
        {item.sellerLocation ? (
          <span className="text-stone/70">
            {" · "}
            {item.sellerLocation}
          </span>
        ) : null}
      </p>

      <h3 className="font-serif text-h4 text-ink leading-tight mb-2">
        <Link
          href={href}
          className="group-hover:text-madder transition-colors underline-offset-4 focus-visible:underline"
        >
          {item.titleEn}
        </Link>
      </h3>

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
        <TierBadge tier={item.sellerTier} />
        {item.giTagCertified && item.giTagRegion && (
          <GITagStamp region={item.giTagRegion} size="sm" />
        )}
        {typeof item.exportReadinessScore === "number" && (
          <ExportReadinessScore
            score={item.exportReadinessScore}
            breakdown={ersBreakdownForUi(
              // Show only the categories that earned points on the card's
              // hover breakdown; recomputing from a partial input is OK
              // because we only need the label list, not a fresh score.
              computeExportReadinessScore({
                titleEn: item.titleEn,
                descriptionEn: null,
                hsCode: null,
                weightG: null,
                lengthCm: null,
                widthCm: null,
                heightCm: null,
                basePriceInr: item.basePriceInr,
                categoryId: null,
                giTagCertified: item.giTagCertified,
                giTagRegion: item.giTagRegion,
                shipToCountryCodes: null,
                photoCount: item.primaryPhoto ? 1 : 0,
                searchTags: undefined,
              }).breakdown,
            )}
          />
        )}
      </div>

      {price && <p className="font-serif text-h4 text-ink mt-3 tracking-[-0.5px]">{price}</p>}

      {/* One-click add. The heart (save) already lives over the photo; this
          completes the pair the card needs to be shoppable without a detour
          to the product page. Variant-required products route there on tap. */}
      <QuickAddButton
        productId={item.id}
        slug={item.slug}
        title={item.titleEn}
        photoUrl={item.primaryPhoto?.url ?? null}
        priceInr={item.basePriceInr}
      />
    </article>
  );
}
