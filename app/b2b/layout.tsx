import { B2BNav } from "@/components/shared/B2BNav";
import { Footer } from "@/components/shared/Footer";

/**
 * B2B (procurement) surface — indigo-accented, business-grade. B2BNav on top,
 * shared Footer beneath. RFQ submission, quote comparison, and sample orders
 * land in Phase 5.
 */
export default function B2BLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <B2BNav />
      <div className="flex-1">{children}</div>
      <Footer />
    </>
  );
}
