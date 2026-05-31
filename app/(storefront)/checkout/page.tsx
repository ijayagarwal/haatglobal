import { CheckoutView } from "@/components/buyer/checkout/CheckoutView";
import { CHECKOUT_COUNTRIES, type CheckoutCountry } from "@/lib/checkout/schema";
import { resolveCountry } from "@/lib/preferences/country";
import { resolveCurrency } from "@/lib/preferences/currency";

export const metadata = {
  title: "Checkout",
};

/**
 * /checkout — Design System v2 §B-04 / Build Spec §7.
 *
 * Thin server shell: resolves the buyer's detected country + currency
 * server-side so the form pre-fills correctly on first paint. Country
 * falls back to the first supported destination ("US") when detection
 * misses or returns a country we don't ship to yet.
 */
export default async function CheckoutPage() {
  const [currency, detectedCountry] = await Promise.all([resolveCurrency(), resolveCountry()]);
  const initialCountry: CheckoutCountry = (CHECKOUT_COUNTRIES as readonly string[]).includes(
    detectedCountry ?? "",
  )
    ? (detectedCountry as CheckoutCountry)
    : "US";

  return (
    <main className="mx-auto max-w-[1200px] px-6 pt-12 pb-mobile-bar md:px-8 md:py-16 md:pb-16">
      <header className="mb-10">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Checkout</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          Almost yours.
        </h1>
      </header>

      <CheckoutView initialCountry={initialCountry} buyerCurrency={currency} />
    </main>
  );
}
