import Link from "next/link";
import { Card } from "@/components/ui/Card";

export const metadata = {
  title: "$1 samples — coming soon",
  robots: { index: false, follow: false },
};

/**
 * /b2b/sample/coming-soon — Plan P5.C044 stub.
 *
 * The full sample-order flow ($1 USD, haat-subsidised DHL Express,
 * tied to a specific product) lands in P5.C046-050. Until then,
 * the "Request $1 sample" CTA on the quote comparison sheet
 * routes here so buyers see what's coming + how to ask for one
 * out-of-band.
 */
export default function SampleComingSoonPage() {
  return (
    <main className="mx-auto max-w-[640px] px-6 py-16 md:px-8 md:py-24">
      <Card>
        <p className="text-label text-indigo mb-2 uppercase tracking-[2px]">haat trade</p>
        <h1 className="font-serif text-h1 leading-snug">$1 samples land soon.</h1>
        <p className="text-body text-stone mt-3">
          Every trade-tier seller will offer a single-unit sample at $1 USD with subsidised DHL
          Express shipping — so you can hold the goods before committing to a bulk order. The flow
          is in build (Plan P5.C046-050).
        </p>
        <p className="text-body text-ink mt-4">
          In the meantime, accept a quote you trust + use the contract page to ask the seller
          directly about a small first run.
        </p>
        <Link
          href="/b2b/dashboard"
          className="text-body-sm text-ink mt-6 inline-block underline-offset-4 hover:underline"
        >
          ← Back to your dashboard
        </Link>
      </Card>
    </main>
  );
}
