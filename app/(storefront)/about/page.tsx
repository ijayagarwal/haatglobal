import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/about` },
  title: "About",
  description: `Why ${siteInfo.brandName} exists and who's behind it.`,
};

/**
 * /about — editorial 1-pager. First-person voice from the founder, no
 * marketing-deck filler. Long-form copy is intentionally hand-written here
 * rather than threaded through t() — see footer i18n-pending pattern.
 */
export default function AboutPage() {
  return (
    <main className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-24">
      <p className="text-label text-stone mb-4 uppercase tracking-[2px]">
        About {siteInfo.brandName}
      </p>
      <h1 className="font-serif text-display text-ink mb-8 leading-[1.05] tracking-[-1.5px]">
        India's marketplace,
        <br />
        to the world.
      </h1>
      <p className="text-stone font-serif italic text-[20px] leading-relaxed mb-12 max-w-[600px]">
        Hi, I'm {siteInfo.founder.name}. I built {siteInfo.brandName} because India's makers
        deserved a better front door to the world than what existed.
      </p>

      <div className="legal-prose">
        <h2>The premise</h2>
        <p>
          A buyer in San Francisco wants a Banarasi shawl. A weaver in Varanasi has spent twelve
          weeks making one. Today, the path between them is broken in too many places —
          intermediaries, opaque pricing, surprise duties at delivery, no story behind the object.
        </p>
        <p>
          {siteInfo.brandName} is the path, rebuilt: every seller verified, every price honest,
          every story told honestly. The buyer sees the full delivered total — item, shipping,
          duties — before paying. The weaver gets paid in INR, on time, while we handle the export
          back-office.
        </p>

        <h2>What we won't do</h2>
        <p>
          We won't run flash sales. We won't put countdown timers on products. We won't manufacture
          urgency. The work doesn't need it — and the brand voice India deserves is editorial, not
          frantic.
        </p>
        <p>
          We won't claim every product is "exclusive" or "limited" when it isn't. We won't use stock
          photography of "rustic markets" to make handmade goods feel exotic. The makers aren't a
          backdrop.
        </p>

        <h2>The team</h2>
        <p>
          We're a small team spread across the globe — designers, engineers, an operations partner
          in Jaipur, and regional liaisons in textile clusters and craft towns who help us find the
          right makers. Small on purpose. The fewer people between a buyer's order and a seller's
          payout, the better the marketplace.
        </p>

        <h2>Where we are</h2>
        <p>
          Our primary office is in {siteInfo.address.city}, {siteInfo.address.state}. We chose
          Jaipur because it sits at the crossroads of craft and commerce — block-printers, hand-loom
          weavers, blue-pottery studios, and lapidaries, all within a morning's drive. If you're
          ever in town, we'd love to host you for a workshop tour.
        </p>

        <h2>What's next</h2>
        <p>
          We're building in the open. Seller onboarding, the AI listing creator, the buyer browsing
          experience, the payments and logistics rails — each piece tested before the next ships.
          The marketplace opens fully when it's honest end-to-end, not a moment before.
        </p>
        <p>
          If you make beautiful things in India, or if you're a buyer who has had it with the
          surprise-duty-at-delivery routine, you're who we're building this for.
        </p>
        <p>— {siteInfo.founder.name}</p>
      </div>

      <div className="border-mist mt-16 flex flex-col gap-4 border-t pt-12 sm:flex-row sm:items-center sm:gap-6">
        <Button asChild size="lg">
          <Link href="/sell">Sell on {siteInfo.brandName}</Link>
        </Button>
        <Link
          href="/contact"
          className="text-body-sm text-stone hover:text-ink transition-colors underline-offset-4 hover:underline"
        >
          Or write to us
        </Link>
      </div>
    </main>
  );
}
