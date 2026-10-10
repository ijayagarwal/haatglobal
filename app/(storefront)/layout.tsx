import { cookies } from "next/headers";
import { SignupPromptModal } from "@/components/auth/SignupPromptModal";
import { BuyerKindPromptGate } from "@/components/buyer/BuyerKindPromptGate";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { CartSync } from "@/components/cart/CartSync";
import { NavratriRibbon } from "@/components/festive/NavratriRibbon";
import { BuyerNav } from "@/components/shared/BuyerNav";
import { CookieConsentBanner } from "@/components/shared/CookieConsentBanner";
import { Footer } from "@/components/shared/Footer";
import { getProfile } from "@/lib/auth/session";
import { CONSENT_COOKIE_NAME, parseConsentCookie } from "@/lib/consent/cookie";
import { resolveNavDestination } from "@/lib/preferences/country";
import { resolveCurrency } from "@/lib/preferences/currency";
import { shippingFromInrMinor } from "@/lib/pricing/shipping-from";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo/json-ld";

/**
 * Storefront (buyer) surface — editorial. BuyerNav on top, Footer beneath,
 * cart drawer mounted once at the layout so any page's add-to-cart call
 * opens it via the Zustand store (lib/cart/store.ts → drawerOpen).
 *
 * Currency + destination country are resolved server-side so the nav +
 * landed prices are correct on first paint (no flash). The pill reads
 * resolveNavDestination() — the buyer's chosen header value, including the
 * "Other" escape hatch — while the product page + cart clamp to a real
 * corridor via resolveSupportedDestination(); the two agree for every
 * corridor and only diverge for "Other" (pill shows "Other", engine
 * prices against US).
 */
export default async function StorefrontLayout({ children }: { children: React.ReactNode }) {
  const [currency, country, cookieStore, profile] = await Promise.all([
    resolveCurrency(),
    resolveNavDestination(),
    cookies(),
    getProfile(),
  ]);
  // Banner shows only when no consent decision is on file (P4.C078).
  const consent = parseConsentCookie(cookieStore.get(CONSENT_COOKIE_NAME)?.value);
  // A signed-in seller's "Sell on haat" CTA jumps straight to their
  // dashboard — skipping the /sell → /seller/signup/account → /seller
  // redirect hop that made the trip take a few seconds. profile is already
  // resolved above (for CartSync), so this is free.
  const isSeller = profile?.type === "seller";
  const sellHref = isSeller ? "/seller" : "/sell";
  const sellLabel = isSeller ? "Seller dashboard" : "Sell on haat";
  return (
    <>
      {/*
       * Skip-to-content link — Plan P6.C026. WCAG 2.1 §2.4.1.
       * Visually hidden by default; keyboard focus brings it
       * on-screen at the top-left so screen-reader and keyboard
       * users can bypass the nav.
       */}
      <a
        href="#main-content"
        className="bg-ink text-paper sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded-card focus:px-4 focus:py-2 focus:outline-none"
      >
        Skip to content
      </a>
      {/*
       * Organization JSON-LD — Plan P6.C048. Site-wide identity
       * payload so Google's knowledge panel + brand carousel
       * have a consistent source.
       */}
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD payload built from typed input via lib/seo/json-ld
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd()) }}
      />
      {/*
       * WebSite + SearchAction — Google may render a sitelinks search box
       * under the brand in results, pointed at /search?q=…
       */}
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD payload built from typed input via lib/seo/json-ld
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd()) }}
      />
      {/* Festival line — renders only while Navratri is on (lib/festive/navratri.ts). */}
      <NavratriRibbon />
      <BuyerNav currency={currency} country={country} sellHref={sellHref} sellLabel={sellLabel} />
      <BuyerKindPromptGate />
      <div id="main-content" className="flex-1">
        {children}
      </div>
      <Footer />
      <CartDrawer currency={currency} shippingFromInrMinor={await shippingFromInrMinor(country)} />
      <CartSync isAuthenticated={profile !== null} />
      {/* Anonymous visitors only — a one-time nudge to create an account. */}
      {profile === null && <SignupPromptModal />}
      {!consent && <CookieConsentBanner />}
    </>
  );
}
