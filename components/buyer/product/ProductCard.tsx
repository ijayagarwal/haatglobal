import Image from "next/image";
import Link from "next/link";
import { GITagStamp } from "@/components/brand/GITagStamp";
import { TierBadge } from "@/components/brand/TierBadge";
import { QuickAddButton } from "@/components/buyer/product/QuickAddButton";
import { WishlistButton } from "@/components/buyer/wishlist/WishlistButton";
import type { Product } from "@/lib/db/schema";
import type { Currency } from "@/lib/fx/types";
import { formatListPrice } from "@/lib/pricing/display-price";

/**
 * <ProductCard /> — editorial buyer-facing card for a published listing.
 *
 * One unified bordered card: the focal photo (4:5) and the info block sit
 * inside the same paper surface, so the image, title, badges, and price
 * read as a single object rather than fragments. Inside the info block:
 * a trust-badge strip (tier + GI stamp) first, then seller line, Fraunces
 * title, and the price pinned to the bottom edge.
 *
 * The card is the link. The buyer arrives at `/products/{slug}` from any
 * surface (search, category, recommendations) by clicking the photo or
 * title — there's no separate "View" CTA. The hover/focus state lifts the
 * title to madder per the Design System §07 cards spec. Two overlays float
 * on the photo: the wishlist heart (top end) and the quick-add plus
 * (bottom end) — the card is shoppable without a detour.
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
  // Wholesale-only listing — no single-order add-to-cart; the card shows a
  // "Bulk only" chip and routes to the RFQ flow instead of quick-add.
  bulkOnly?: boolean;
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
  // basePriceInr is paise (minor units). formatListPrice is THE shared
  // list-price formula — the product page headline uses the same one, so
  // the number never changes between browse and detail.
  const price =
    item.basePriceInr !== null ? formatListPrice(item.basePriceInr, displayCurrency) : null;

  const showBadgeStrip = item.sellerTier !== "new" || (item.giTagCertified && item.giTagRegion);

  return (
    <article className="group border-mist bg-paper rounded-card flex h-full flex-col overflow-hidden border">
      {/* White tile + object-contain so the WHOLE product is shown, never
          cropped — seller phone photos aren't uniformly framed, and cropping
          was hiding the hero. Full product, centred, popping on white. */}
      <div className="bg-paper border-mist relative aspect-[4/5] overflow-hidden border-b p-2">
        <Link href={href} className="relative block h-full w-full">
          {item.primaryPhoto ? (
            <Image
              src={item.primaryPhoto.url}
              alt={item.primaryPhoto.alt}
              fill
              priority={priority}
              sizes="(min-width: 1024px) 33vw, 50vw"
              className="object-contain transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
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
        {/* Wholesale-only listings never quick-add — a card tap goes to the
            product page's RFQ flow. Retail listings keep the one-tap plus:
            the heart (save) holds the top corner, this completes the pair
            the card needs to be shoppable without a detour. */}
        {item.bulkOnly ? (
          <span className="bg-ink/85 text-paper text-caption absolute start-2 bottom-2 rounded-pill px-2.5 py-1 uppercase tracking-[1.5px] backdrop-blur-sm">
            Bulk only
          </span>
        ) : (
          <QuickAddButton
            productId={item.id}
            slug={item.slug}
            title={item.titleEn}
            photoUrl={item.primaryPhoto?.url ?? null}
            priceInr={item.basePriceInr}
          />
        )}
      </div>

      <div className="flex flex-1 flex-col p-3 md:p-4">
        {/* Trust strip — tier + GI stamp only. Export Readiness Score is a
            seller-improvement metric and is intentionally not shown to
            buyers. */}
        {showBadgeStrip && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <TierBadge tier={item.sellerTier} size="sm" />
            {item.giTagCertified && item.giTagRegion && (
              <GITagStamp region={item.giTagRegion} size="sm" />
            )}
          </div>
        )}

        <p className="text-caption text-stone mb-1 uppercase tracking-[1.5px]">
          {item.sellerName}
          {item.sellerLocation ? (
            <span className="text-stone/70">
              {" · "}
              {item.sellerLocation}
            </span>
          ) : null}
        </p>

        <h3 className="font-serif text-h4 text-ink leading-tight">
          <Link
            href={href}
            className="group-hover:text-madder transition-colors underline-offset-4 focus-visible:underline"
          >
            {item.titleEn}
          </Link>
        </h3>

        {price && (
          <p className="font-serif text-h4 text-ink mt-auto pt-2 tracking-[-0.5px]">{price}</p>
        )}
      </div>
    </article>
  );
}
