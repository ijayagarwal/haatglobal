import Link from "next/link";
import { Button } from "@/components/ui/Button";

export const metadata = { title: "Source from India — haat trade" };

/**
 * B2B landing — minimal stub. The full procurement pitch + RFQ entry land in
 * Phase 5 (B2B-01). Verifies the indigo B2B surface chrome for now.
 */
export default function B2BLandingPage() {
  return (
    <main className="mx-auto max-w-[1080px] px-6 py-24 md:px-8">
      <p className="text-label text-indigo mb-4 uppercase">haat trade</p>
      <h1 className="font-serif text-h1 max-w-2xl">Source authentic Indian goods, at scale.</h1>
      <p className="text-body-lg text-stone mt-6 max-w-xl">
        Submit a request for quote, compare bids from audited trade-tier sellers, order a sample,
        then commit to bulk — all in one place.
      </p>
      <div className="mt-8 flex gap-3">
        <Button asChild variant="primary-indigo">
          <Link href="/b2b/rfq/new">Request a quote</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href="/business/register">Create a business account</Link>
        </Button>
      </div>
    </main>
  );
}
