import { ImageSquare, SealCheck } from "@phosphor-icons/react/dist/ssr";
import Image from "next/image";
import Link from "next/link";
import { GITagStamp } from "@/components/brand/GITagStamp";
import { QuickAddButton } from "@/components/buyer/product/QuickAddButton";
import { WishlistButton } from "@/components/buyer/wishlist/WishlistButton";
import type { Product } from "@/lib/db/schema";
import type { Currency } from "@/lib/fx/types";
import { formatListPrice } from "@/lib/pricing/display-price";

/**
 * <ProductCard /> — editorial buyer-facing card for a published listing.
 *
 * One bordered paper card: the photo (4:5, whole product shown — seller
 * photos aren't uniformly framed, so it is never cropped) above a fixed
 * three-line rhythm — maker line, title (two lines at most), price. Every
 * card in a row therefore lines up: titles start at the same height and
 * prices sit on one baseline, however many badges a listing has.
 *
 * Trust marks ride inside that rhythm instead of adding a row: a sage /
 * indigo seal beside the maker's name for haat verified / trade sellers,
 * and the brass GI mark beside the price (where the homepage copy says it
 * is). Two overlays float on the photo: save (top end) and quick-add or the
 * "Bulk only" chip (bottom).
 *
 * The title is the card's one link for keyboards and screen readers; the
 * photo link duplicates it for pointers only (tabIndex -1, aria-hidden).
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
  const gi = item.giTagCertified && item.giTagRegion ? item.giTagRegion : null;
  const seal =
    item.sellerTier === "trade"
      ? { label: "haat trade seller", tone: "text-indigo" }
      : item.sellerTier === "verified"
        ? { label: "haat verified seller", tone: "text-sage" }
        : null;

  return (
    <article className="group border-mist bg-paper rounded-card flex h-full flex-col overflow-hidden border transition-shadow duration-300 hover:shadow-[0_10px_30px_-18px_rgba(20,17,12,0.35)]">
      <div className="bg-paper relative aspect-[4/5] overflow-hidden p-2">
        {/* prefetch off: a grid of cards would otherwise ask the server to
            render every product page in view (each is a full server render). */}
        <Link
          href={href}
          prefetch={false}
          tabIndex={-1}
          aria-hidden
          className="relative block h-full w-full"
        >
          {item.primaryPhoto ? (
            <Image
              src={item.primaryPhoto.url}
              alt=""
              fill
              priority={priority}
              sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
              className="object-contain transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <span className="bg-bone-d text-stone rounded-card flex h-full w-full flex-col items-center justify-center gap-2">
              <ImageSquare size={28} weight="light" aria-hidden />
              <span className="text-caption">Photo coming soon</span>
            </span>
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
            product page's RFQ flow. Retail listings keep the one-tap plus. */}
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

      <div className="border-mist flex flex-1 flex-col border-t p-3 md:p-4">
        <p className="text-caption text-stone mb-1.5 flex min-w-0 items-center gap-1 uppercase tracking-[1.2px]">
          <span className="truncate">
            {item.sellerName}
            {item.sellerLocation ? (
              <span className="text-stone/70">
                {" · "}
                {item.sellerLocation}
              </span>
            ) : null}
          </span>
          {seal && (
            <span role="img" aria-label={seal.label} title={seal.label} className="shrink-0">
              <SealCheck size={14} weight="fill" className={seal.tone} aria-hidden />
            </span>
          )}
        </p>

        <h3 className="font-serif text-h4 text-ink line-clamp-2 leading-snug">
          <Link
            href={href}
            prefetch={false}
            className="group-hover:text-madder transition-colors underline-offset-4 focus-visible:underline"
          >
            {item.titleEn}
          </Link>
        </h3>

        {(price || gi) && (
          <div className="mt-auto flex items-center justify-between gap-2 pt-3">
            {price ? (
              <p className="font-serif text-h4 text-ink tabular-nums tracking-[-0.3px]">{price}</p>
            ) : (
              <span />
            )}
            {gi && <GITagStamp region={gi} size="sm" compact className="shrink-0" />}
          </div>
        )}
      </div>
    </article>
  );
}
