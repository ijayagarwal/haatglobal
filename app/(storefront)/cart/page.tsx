import { CartView } from "@/components/buyer/cart/CartView";
import { resolveCountry } from "@/lib/preferences/country";
import { resolveCurrency } from "@/lib/preferences/currency";

export const metadata = {
  title: "Your cart",
};

const SUPPORTED_DESTINATIONS = ["US", "GB", "AE", "CA", "AU", "SG", "DE", "FR"] as const;

/**
 * /cart — Design System v2 §B-04 / Build Spec §7.
 *
 * Thin server shell: resolves the buyer's destination + currency
 * server-side (no flash) and hands them to <CartView />, which owns the
 * client cart store + the per-bundle landed-cost render loop.
 *
 * Country falls back to "US" when detection misses, matching the rule
 * the storefront layout uses for the CountryPicker — keeps the picker
 * and the landed price honest about each other.
 */
export default async function CartPage() {
  const [currency, detectedCountry] = await Promise.all([resolveCurrency(), resolveCountry()]);
  const buyerCountry = (SUPPORTED_DESTINATIONS as readonly string[]).includes(detectedCountry ?? "")
    ? (detectedCountry as string)
    : "US";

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
