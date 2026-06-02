import Link from "next/link";
import { Card } from "@/components/ui/Card";

export const metadata = {
  title: "Request a $1 sample",
  robots: { index: false, follow: false },
};

/**
 * /b2b/sample/coming-soon — Plan P5.C044 landing.
 *
 * The QuoteDetailSheet's "$1 sample" CTA lands here because a
 * quote sits at the RFQ-category level — there's no single
 * product to sample yet. This page explains the program + sends
 * the buyer to the seller's storefront to pick one.
 *
 * The real sample-order route lives at /products/[slug]/sample
 * (P5.C046) — every product page surfaces a "$1 sample" button
 * once the seller is trade-tier.
 */
export default function SampleLandingPage() {
  return (
    <main className="mx-auto max-w-[640px] px-6 py-16 md:px-8 md:py-24">
      <Card>
        <p className="text-label text-indigo mb-2 uppercase tracking-[2px]">haat trade</p>
        <h1 className="font-serif text-h1 leading-snug">Sample any trade-tier product for $1.</h1>
        <p className="text-body text-stone mt-3">
          Every published product from a trade-tier seller carries a "Request a sample" link on its
          page. haat covers DHL Express shipping; the buyer pays $1 USD. Most samples arrive in 3-7
          business days.
        </p>
        <p className="text-body text-ink mt-4">
          Quotes sit at the category level, so the request lives on the product page itself — browse
          this seller's catalogue or jump straight to a listing you're considering.
        </p>
        <p className="text-caption text-stone mt-3">
          Cap: five samples per business per rolling 30 days.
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
