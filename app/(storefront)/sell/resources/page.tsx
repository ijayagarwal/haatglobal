import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/sell/resources` },
  title: "Seller resources",
  description: `Guides, references, and answers for sellers building their shop on ${siteInfo.brandName}.`,
};

/**
 * /sell/resources — companion to /sell. A small editorial directory of
 * the reference material a seller needs before, during, and after they
 * publish their first listing.
 *
 * Most items here are still inline-content rather than separate pages —
 * we'd rather a seller read one solid resource page than navigate ten
 * thin ones. The /seller/* dashboard surfaces fill the rest of the
 * journey once an account exists.
 */
export default function SellerResourcesPage() {
  return (
    <main className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-24">
      <p className="text-label text-stone mb-4 uppercase tracking-[2px]">Seller resources</p>
      <h1 className="font-serif text-display text-ink mb-6 leading-[1.05] tracking-[-1.5px]">
        Everything you need, before and after you list.
      </h1>
      <p className="text-stone font-serif italic text-[18px] md:text-[20px] leading-relaxed mb-12 max-w-[560px]">
        A small library — what to bring to the signup, how the AI Listing Creator works, what
        happens when an order lands, and the lines we draw on what can and can't be sold.
      </p>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">Before you sign up</h2>
        <ul className="text-body text-stone flex flex-col gap-3 leading-relaxed">
          <li>
            <Link
              href="/sell/compliance"
              className="text-ink underline underline-offset-4 hover:text-madder"
            >
              Compliance — what you'll need
            </Link>{" "}
            — identity, business basics, bank account, and the tier-unlock documents.
          </li>
          <li>
            <Link href="/sell" className="text-ink underline underline-offset-4 hover:text-madder">
              How the tiers work
            </Link>{" "}
            — New, Verified, Trade. What each one means and how movement happens.
          </li>
        </ul>
      </section>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">While you list</h2>
        <ul className="text-body text-stone flex flex-col gap-3 leading-relaxed">
          <li>
            <span className="text-ink">Photographing for haat.</span> Natural daylight, plain
            background, a hero shot first then three to five context shots. Don't over-edit. Show
            the texture.
          </li>
          <li>
            <span className="text-ink">The AI Listing Creator.</span> Upload your photos, type one
            or two sentences in the language you think in, pick a category. The drafter writes the
            title, the description, the suggested HS code, and a price band. You review every field
            before publish — the AI never publishes for you.
          </li>
          <li>
            <span className="text-ink">Pricing the piece.</span> List the maker's price in INR.
            Buyers see your price in their currency, with shipping, duties, and taxes itemised at
            checkout; the platform absorbs the FX variance and the customs paperwork.
          </li>
        </ul>
      </section>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">After an order lands</h2>
        <ul className="text-body text-stone flex flex-col gap-3 leading-relaxed">
          <li>
            <span className="text-ink">Pack within 48 hours.</span> The dashboard shows a pack-by
            countdown on every order. Book your courier, enter the tracking ID on the order page,
            and the platform generates the customs paperwork and keeps the buyer posted.
          </li>
          <li>
            <span className="text-ink">Get paid in INR.</span> Funds sit in escrow until the buyer
            confirms delivery. Payouts follow tier cadence — ten days, seven, or three.
          </li>
          <li>
            <span className="text-ink">Disputes.</span> The buyer raises an issue from their order
            page. You'll see the request in your dashboard with a clear timeline and a 48-hour
            window to respond. Resolution is on us, not on you alone.
          </li>
        </ul>
      </section>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">What can't be sold</h2>
        <p className="text-body text-stone leading-relaxed mb-3">A short list with hard lines:</p>
        <ul className="text-body text-stone flex flex-col gap-2 leading-relaxed">
          <li>Antiques older than 100 years, ivory, or wildlife products.</li>
          <li>Weapons or weapon parts of any kind, narcotics.</li>
          <li>Counterfeits or unauthorised reproductions of branded goods.</li>
          <li>
            Anything that misrepresents a GI Tag without official Indian registry confirmation.
          </li>
        </ul>
      </section>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">Reach a human</h2>
        <p className="text-body text-stone leading-relaxed">
          Stuck on a listing, a compliance question, or an order? Email{" "}
          <a
            href={`mailto:${siteInfo.email}?subject=Seller%20question`}
            className="text-ink underline underline-offset-4 hover:text-madder"
          >
            {siteInfo.email}
          </a>{" "}
          and mention your seller name + order number where relevant. We aim to respond within one
          business day.
        </p>
      </section>

      <div className="border-mist mt-16 flex flex-col gap-4 border-t pt-12 sm:flex-row sm:items-center sm:gap-6">
        <Button asChild size="lg">
          <Link href="/seller/signup/account">Start your shop</Link>
        </Button>
        <Link
          href="/sell"
          className="text-body-sm text-stone hover:text-ink transition-colors underline-offset-4 hover:underline"
        >
          Back to seller overview
        </Link>
      </div>
    </main>
  );
}
