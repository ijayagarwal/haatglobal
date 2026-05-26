import { BuyerNav } from "@/components/shared/BuyerNav";
import { Footer } from "@/components/shared/Footer";

/**
 * Storefront (buyer) surface — editorial. BuyerNav on top, Footer beneath.
 * Wraps the home page, category/product/cart/collections/stories, and the
 * buyer account area.
 */
export default function StorefrontLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <BuyerNav />
      <div className="flex-1">{children}</div>
      <Footer />
    </>
  );
}
