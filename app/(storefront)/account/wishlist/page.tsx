import Link from "next/link";
import { WishlistMoveToCart } from "@/components/buyer/wishlist/WishlistMoveToCart";
import { WishlistRemoveButton } from "@/components/buyer/wishlist/WishlistRemoveButton";
import { requireUser } from "@/lib/auth/session";
import { formatCurrency } from "@/lib/i18n/format";
import { loadWishlistItems } from "@/lib/wishlist/query";

export const metadata = {
  title: "Your saved pieces",
};

/**
 * /account/wishlist — Spec §6.1 saved-for-later surface.
 *
 * Authed-only (anonymous → /login?next=/account/wishlist). Lists every
 * piece the buyer saved, newest at the top, with the primary photo,
 * title + seller, INR price, "Move to cart", and "Remove" actions. We
 * don't render a "share this list" surface yet — public wishlists are
 * Phase 5 territory and need their own consent flow.
 *
 * Unpublished products are filtered out at the query layer so the page
 * never lists an item that's no longer buyable; the row simply
 * disappears the next time the buyer lands here.
 */
export default async function WishlistPage() {
  const profile = await requireUser("/account/wishlist");
  const items = await loadWishlistItems(profile.id);

  return (
    <article className="mx-auto max-w-3xl px-6 py-12 md:px-8 md:py-16">
      <header className="mb-10">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Your saved</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          {items.length === 0
            ? "Saved is a quiet corner."
            : `${items.length} ${items.length === 1 ? "piece" : "pieces"} you're holding onto.`}
        </h1>
        <p className="text-body text-stone mt-3 max-w-prose">
          {items.length === 0
            ? "Find a piece you love, tap the heart, and it'll wait here for you."
            : "Move one to the cart when you're ready, or set it down — it'll stay here."}
        </p>
      </header>

      {items.length === 0 ? (
        <div className="border-mist bg-paper rounded-card border px-8 py-12 text-center">
          <p className="text-body text-stone mb-4">Nothing saved yet.</p>
          <Link href="/" className="text-ink text-body-sm underline underline-offset-4">
            Wander the haat
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-6">
          {items.map((item) => (
            <li key={item.id} className="border-mist bg-paper rounded-card flex gap-5 border p-5">
              <Link
                href={`/products/${item.productSlug}`}
                className="border-mist bg-bone-d aspect-[4/5] w-24 shrink-0 overflow-hidden rounded-xs border"
              >
                {item.primaryPhotoUrl ? (
                  // biome-ignore lint/performance/noImgElement: Supabase Storage public URL; Next/Image remote patterns land in P6
                  <img
                    src={item.primaryPhotoUrl}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : null}
              </Link>

              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <p className="text-caption text-stone uppercase tracking-[1.5px]">
                  {item.sellerName}
                </p>
                <h2 className="font-serif text-h4 text-ink leading-tight">
                  <Link
                    href={`/products/${item.productSlug}`}
                    className="hover:text-madder underline-offset-4 hover:underline"
                  >
                    {item.productTitle}
                  </Link>
                </h2>
                <p className="text-body text-ink mt-1 font-serif">
                  {item.basePriceInr !== null
                    ? formatCurrency(item.basePriceInr, "INR", { hideDecimals: true })
                    : "—"}
                </p>

                <div className="mt-3 flex flex-wrap gap-3">
                  <WishlistMoveToCart
                    productId={item.productId}
                    sellerId={item.sellerId}
                    productTitle={item.productTitle}
                    productSlug={item.productSlug}
                    basePriceInr={item.basePriceInr}
                    primaryPhotoUrl={item.primaryPhotoUrl}
                  />
                  <WishlistRemoveButton
                    productId={item.productId}
                    productTitle={item.productTitle}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
