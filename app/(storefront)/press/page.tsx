import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/press` },
  title: "Press",
  description: `Media enquiries, founder bio, and brand assets for ${siteInfo.brandName}.`,
};

/**
 * /press — single editorial page for media + brand contacts. No
 * downloadable press kit zip yet (lands when the marketplace has
 * shipped enough story to warrant one); meanwhile a journalist gets
 * a clear contact + the lines they need to write the piece.
 */
export default function PressPage() {
  return (
    <main className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-24">
      <p className="text-label text-stone mb-4 uppercase tracking-[2px]">Press</p>
      <h1 className="font-serif text-display text-ink mb-6 leading-[1.05] tracking-[-1.5px]">
        Write to us.
      </h1>
      <p className="text-stone font-serif italic text-[18px] md:text-[20px] leading-relaxed mb-16 max-w-[560px]">
        We're early. We're happy to talk about what we're building, who we're building it for, and
        why India's makers deserved a better front door to the world.
      </p>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">Media contact</h2>
        <p className="text-body text-stone leading-relaxed mb-3">
          Mark your subject line <span className="text-ink">&ldquo;Press&rdquo;</span> so it reaches
          the right inbox.
        </p>
        <a
          href={`mailto:${siteInfo.email}?subject=Press`}
          className="text-ink font-serif text-[22px] hover:text-madder transition-colors"
        >
          {siteInfo.email}
        </a>
      </section>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">In one line</h2>
        <p className="text-body text-stone leading-relaxed">
          <span className="text-ink">{siteInfo.brandName}</span> is a premium global marketplace for
          products made in India — every seller verified, every price clear, every story told
          honestly. Sellers are paid in INR, on schedule, while we handle the export back-office.
        </p>
      </section>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">In a paragraph</h2>
        <p className="text-body text-stone leading-relaxed mb-3">
          Today, a buyer in San Francisco who wants a Banarasi shawl and a weaver in Varanasi who
          spent twelve weeks making one are separated by intermediaries, opaque pricing, surprise
          duties at delivery, and no story behind the object. {siteInfo.brandName} is rebuilding
          that path — KYC-verified sellers, GI Tag stamps from the official Indian registry, clear
          prices with the full delivered total itemised before payment, an AI Listing Creator that
          drafts a publish-ready listing in under a minute, and escrow-protected payouts in INR to
          the maker's Indian bank.
        </p>
      </section>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">Founder</h2>
        <p className="text-body text-stone leading-relaxed mb-3">
          <span className="text-ink">{siteInfo.founder.name}</span>, founder. Based in{" "}
          {siteInfo.address.city}, {siteInfo.address.state}. Reachable at{" "}
          <a
            href={`mailto:${siteInfo.email}`}
            className="text-ink underline underline-offset-4 hover:text-madder"
          >
            {siteInfo.email}
          </a>
          .
        </p>
      </section>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">Brand notes</h2>
        <ul className="text-body text-stone flex flex-col gap-2 leading-relaxed">
          <li>
            Wordmark is always lowercase <span className="text-ink">haat</span>, set in Fraunces
            300/400.
          </li>
          <li>The brand colour is bone (#F5F1EA). The text colour is ink (#14110C).</li>
          <li>No festival aesthetic, no saffron, no flag colours, no countdown timers.</li>
          <li>India lives in the colour names, not the saturation.</li>
        </ul>
      </section>

      <div className="border-mist mt-16 flex flex-col gap-4 border-t pt-12 sm:flex-row sm:items-center sm:gap-6">
        <Button asChild size="lg">
          <Link href="/about">Read the long version</Link>
        </Button>
        <Link
          href="/contact"
          className="text-body-sm text-stone hover:text-ink transition-colors underline-offset-4 hover:underline"
        >
          Or write directly
        </Link>
      </div>
    </main>
  );
}
