import { CartView } from "@/components/buyer/cart/CartView";
import { resolveSupportedDestination } from "@/lib/preferences/country";
import { resolveCurrency } from "@/lib/preferences/currency";

export const metadata = {
  // A cart is one buyer's, and an indexed /cart is a soft-404 in the results.
  robots: { index: false, follow: false },
  title: "Your cart",
};

/**
 * /cart — Design System v2 §B-04 / Build Spec §7.
 *
 * Thin server shell: resolves the buyer's destination + currency
 * server-side (no flash) and hands them to <CartView />, which owns the
 * client cart store + the per-bundle landed-cost render loop.
 *
 * Destination clamped via the shared resolveSupportedDestination()
 * helper so the cart agrees with the header pill + product page.
 */
export default async function CartPage() {
  const [currency, buyerCountry] = await Promise.all([
    resolveCurrency(),
    resolveSupportedDestination(),
  ]);

  return (
    <main className="mx-auto max-w-[1080px] px-6 pt-12 pb-mobile-bar md:px-8 md:py-16 md:pb-16">
      <header className="mb-10">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Your cart</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          Hold what you love.
        </h1>
      </header>

      <CartView buyerCountry={buyerCountry} buyerCurrency={currency} />
    </main>
  );
}
