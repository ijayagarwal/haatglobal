import { SellerSignupChecklist } from "@/components/seller/SellerSignupChecklist";
import { SellerSignupHeader } from "@/components/seller/SellerSignupHeader";

/**
 * Seller signup shell — Design System v2 §10 S-01.
 *
 * Header with wordmark + step indicator + 5-segment progress bar, then a
 * two-column body: the step form (max 560px) and the sticky "What you'll
 * need" rail. Deliberately NOT under the (auth) route group, whose max-w-md
 * shell is too narrow for this two-column layout.
 */
export default function SellerSignupLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-bone text-ink flex min-h-screen flex-col">
      <SellerSignupHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12 md:px-8">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,560px)_280px]">
          <div>{children}</div>
          <div className="lg:sticky lg:top-12 lg:self-start">
            <SellerSignupChecklist />
          </div>
        </div>
      </main>
    </div>
  );
}
