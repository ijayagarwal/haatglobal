import { CartDrawer } from "@/components/cart/CartDrawer";
import { BuyerNav } from "@/components/shared/BuyerNav";
import { Footer } from "@/components/shared/Footer";
import { resolveCountry } from "@/lib/preferences/country";
import { resolveCurrency } from "@/lib/preferences/currency";

/**
 * Storefront (buyer) surface — editorial. BuyerNav on top, Footer beneath,
 * cart drawer mounted once at the layout so any page's add-to-cart call
 * opens it via the Zustand store (lib/cart/store.ts → drawerOpen).
 *
 * Currency + destination country are resolved server-side so the nav +
 * landed prices are correct on first paint (no flash). The country falls
 * back to "US" when detection misses, so the picker always shows a real
 * supported destination.
 */
export default async function StorefrontLayout({ children }: { children: React.ReactNode }) {
  const [currency, detectedCountry] = await Promise.all([resolveCurrency(), resolveCountry()]);
  const SUPPORTED = ["US", "GB", "AE", "CA", "AU", "SG", "DE", "FR"] as const;
  const country = (SUPPORTED as readonly string[]).includes(detectedCountry ?? "")
    ? (detectedCountry as string)
    : "US";
  return (
    <>
      <BuyerNav currency={currency} country={country} />
      <div className="flex-1">{children}</div>
      <Footer />
      <CartDrawer />
    </>
  );
}
