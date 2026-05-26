import { BuyerNav } from "@/components/shared/BuyerNav";
import { Footer } from "@/components/shared/Footer";
import { resolveCurrency } from "@/lib/preferences/currency";

/**
 * Storefront (buyer) surface — editorial. BuyerNav on top, Footer beneath.
 * Resolves the buyer's currency server-side so the nav + prices are correct on
 * first paint (no flash).
 */
export default async function StorefrontLayout({ children }: { children: React.ReactNode }) {
  const currency = await resolveCurrency();
  return (
    <>
      <BuyerNav currency={currency} />
      <div className="flex-1">{children}</div>
      <Footer />
    </>
  );
}
