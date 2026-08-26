import { desc, eq } from "drizzle-orm";
import Script from "next/script";
import { CheckoutView } from "@/components/buyer/checkout/CheckoutView";
import { getProfile } from "@/lib/auth/session";
import { CHECKOUT_COUNTRIES, type CheckoutCountry } from "@/lib/checkout/schema";
import { db } from "@/lib/db/client";
import { buyerAddresses, buyerPaymentMethods } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { getEnabledPaymentMethods } from "@/lib/integrations/payment";
import { resolveCountry } from "@/lib/preferences/country";
import { resolveCurrency } from "@/lib/preferences/currency";

export const metadata = {
  // Checkout is per-buyer and behind a cart; never a landing page.
  robots: { index: false, follow: false },
  title: "Checkout",
};

/**
 * /checkout — Design System v2 §B-04 / Build Spec §7, Plan P4.C067.
 *
 * Thin server shell: resolves the buyer's detected country + currency
 * server-side so the form pre-fills correctly on first paint. Country
 * falls back to the first supported destination ("US") when detection
 * misses or returns a country we don't ship to yet.
 *
 * Returning-buyer pre-fill (P4.C067): when the buyer is signed in,
 * we load their default address + email + any saved card descriptors
 * and pass them down. The form lands populated; the saved-cards
 * picker surfaces above the inline card form (quick-charge action
 * lands in a follow-up runbook task).
 */
export default async function CheckoutPage() {
  const [currency, detectedCountry, profile] = await Promise.all([
    resolveCurrency(),
    resolveCountry(),
    getProfile(),
  ]);
  const initialCountry: CheckoutCountry = (CHECKOUT_COUNTRIES as readonly string[]).includes(
    detectedCountry ?? "",
  )
    ? (detectedCountry as CheckoutCountry)
    : "US";

  // Quick-checkout pre-fill — only for signed-in buyers. Guest
  // checkout stays single-purpose (it's the dominant first-time path).
  let prefilled:
    | {
        email?: string;
        phone?: string;
        shipTo?: {
          fullName?: string;
          line1?: string;
          line2?: string;
          city?: string;
          region?: string;
          postalCode?: string;
          country?: string;
        };
      }
    | undefined;
  let savedMethods:
    | Array<{ id: string; brand: string | null; last4: string | null; isDefault: boolean }>
    | undefined;

  if (profile) {
    const [defaultAddress] = await db
      .select()
      .from(buyerAddresses)
      .where(eq(buyerAddresses.userId, profile.id))
      .orderBy(desc(buyerAddresses.isDefault), desc(buyerAddresses.createdAt))
      .limit(1);
    if (defaultAddress) {
      prefilled = {
        email: profile.email ?? undefined,
        phone: profile.phone ?? undefined,
        shipTo: {
          fullName: defaultAddress.fullName,
          line1: defaultAddress.line1,
          line2: defaultAddress.line2 ?? undefined,
          city: defaultAddress.city,
          region: defaultAddress.region,
          postalCode: defaultAddress.postalCode,
          country: defaultAddress.country,
        },
      };
    } else if (profile.email) {
      prefilled = { email: profile.email };
    }

    const methods = await db
      .select({
        id: buyerPaymentMethods.id,
        brand: buyerPaymentMethods.brand,
        last4: buyerPaymentMethods.last4,
        isDefault: buyerPaymentMethods.isDefault,
      })
      .from(buyerPaymentMethods)
      .where(eq(buyerPaymentMethods.userId, profile.id))
      .orderBy(desc(buyerPaymentMethods.isDefault), desc(buyerPaymentMethods.createdAt))
      .limit(5);
    if (methods.length > 0) savedMethods = methods;
  }

  // Which payment methods the buyer can choose from, resolved at SSR so
  // the client gets the right surface on first paint (no flash). Each SDK
  // script only loads when its method is enabled — a PayPal-only buyer
  // never downloads Razorpay's checkout.js and vice-versa.
  const enabledMethods = getEnabledPaymentMethods();

  return (
    <main className="mx-auto max-w-[1200px] px-6 pt-12 pb-mobile-bar md:px-8 md:py-16 md:pb-16">
      {enabledMethods.includes("razorpay") && (
        <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      )}

      <header className="mb-10">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Checkout</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          Almost yours.
        </h1>
      </header>

      <CheckoutView
        initialCountry={initialCountry}
        buyerCurrency={currency}
        enabledMethods={enabledMethods}
        paypalPublicClientId={
          enabledMethods.includes("paypal") ? (env.NEXT_PUBLIC_PAYPAL_CLIENT_ID ?? null) : null
        }
        paypalEnv={env.PAYPAL_ENV}
        prefilled={prefilled}
        savedMethods={savedMethods}
      />
    </main>
  );
}
