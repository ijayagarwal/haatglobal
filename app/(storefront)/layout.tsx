import { cookies } from "next/headers";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { BuyerNav } from "@/components/shared/BuyerNav";
import { CookieConsentBanner } from "@/components/shared/CookieConsentBanner";
import { Footer } from "@/components/shared/Footer";
import { CONSENT_COOKIE_NAME, parseConsentCookie } from "@/lib/consent/cookie";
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
  const [currency, detectedCountry, cookieStore] = await Promise.all([
    resolveCurrency(),
    resolveCountry(),
    cookies(),
  ]);
  const SUPPORTED = ["US", "GB", "AE", "CA", "AU", "SG", "DE", "FR"] as const;
  const country = (SUPPORTED as readonly string[]).includes(detectedCountry ?? "")
    ? (detectedCountry as string)
    : "US";
  // Banner shows only when no consent decision is on file (P4.C078).
  const consent = parseConsentCookie(cookieStore.get(CONSENT_COOKIE_NAME)?.value);
  return (
    <>
      <BuyerNav currency={currency} country={country} />
      <div className="flex-1">{children}</div>
      <Footer />
      <CartDrawer />
      {!consent && <CookieConsentBanner />}
    </>
  );
}
