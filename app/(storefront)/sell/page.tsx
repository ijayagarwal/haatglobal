import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { SELLER_GUIDES } from "@/lib/guides/registry";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/sell` },
  title: "Sell on haat",
  description:
    "Reach buyers in 75+ countries. We handle the language, compliance, and logistics — you make.",
};

/**
 * /sell — seller landing. Editorial pitch + single CTA into the existing
 * 5-step onboarding at /seller/signup/account.
 *
 * Tier table, compliance details, and resources will sit under
 * /sell/{tiers,compliance,resources} in P5.C076-080 once we have real
 * compliance content to publish.
 */
export default function SellPage() {
  const pillars = [
    {
      title: "Reach 75+ countries",
      body: "Buyers across the US, UK, EU, GCC, Canada, Australia and Singapore discover your work in their language and pay in their currency.",
    },
    {
      title: "We handle the export back-office",
      body: "Duty calculation, customs paperwork, carrier booking, currency conversion, returns. You pack. We ship, clear, and deliver.",
    },
    {
      title: "Paid in INR, securely",
      body: "Buyers pay upfront; the money sits safely in escrow until delivery, then settles to your Indian bank — ten days for New sellers, seven for Verified, three for Trade. You set your price and receive all of it — no commission taken out, no surprise deductions. Buyers see your price plus haat's margin.",
    },
    {
      title: "We run your ads for you",
      body: "haat Ads: our specialist team runs Instagram, Facebook, Google and Pinterest campaigns for your pieces in the countries that buy them. No ad account, no card, no learning curve — you approve the plan and see every rupee of spend and every order it brings.",
    },
    {
      title: "AI helps you list",
      body: "Upload photos, type a few words, our listing creator drafts the title, description, HS code, and suggested price. You review and publish — typically under a minute end-to-end.",
    },
  ];

  return (
    <main>
      {/* Hero */}
      <section className="bg-bone-d">
        <div className="mx-auto max-w-[1080px] px-6 py-14 md:px-8 md:py-32">
          <p className="text-label text-stone mb-4 uppercase tracking-[2px]">
            Sell on {siteInfo.brandName}
          </p>
          <h1 className="font-serif text-h1 md:text-hero text-ink max-w-3xl leading-[1.05] md:leading-[0.95] tracking-[-1px] md:tracking-[-2.5px] mb-6 md:mb-8">
            Your craft, in front of the world.
          </h1>
          <p className="text-stone font-serif italic text-[18px] md:text-[22px] leading-snug md:leading-relaxed max-w-[620px] mb-8 md:mb-10">
            A premium global marketplace for products made in India. Verified sellers. One honest
            price. Every story told well.
          </p>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <Button asChild size="lg">
              <Link href="/seller/signup/account">Start your shop</Link>
            </Button>
            <Link
              href="/login?next=/seller"
              className="text-body-sm text-stone hover:text-ink transition-colors underline-offset-4 hover:underline"
            >
              Already a seller? Sign in
            </Link>
          </div>
        </div>
      </section>

      {/* Pillars */}
      <section className="mx-auto max-w-[1080px] px-6 py-20 md:px-8 md:py-28">
        <h2 className="font-serif text-display text-ink mb-12 leading-tight tracking-[-1px]">
          What you get
        </h2>
        <div className="grid gap-10 md:grid-cols-2 md:gap-x-16 md:gap-y-14">
          {pillars.map((p) => (
            <div key={p.title}>
              <h3 className="font-serif text-[24px] text-ink mb-3 leading-tight tracking-[-0.5px]">
                {p.title}
              </h3>
              <p className="text-body text-stone leading-relaxed max-w-prose">{p.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Seller guides — internal links into the content hub. Helps sellers
          research the export path AND passes link equity to the guides. */}
      <section className="mx-auto max-w-[1080px] px-6 pb-4 md:px-8">
        <div className="border-mist border-t pt-16">
          <h2 className="font-serif text-h2 text-ink mb-3 leading-tight">
            New to exporting? Start here.
          </h2>
          <p className="text-body text-stone mb-8 max-w-prose leading-relaxed">
            Practical, jargon-free guides to selling globally from India — registrations, HS codes,
            shipping, pricing, and getting paid.
          </p>
          <ul className="grid gap-4 sm:grid-cols-2">
            {SELLER_GUIDES.slice(0, 4).map((g) => (
              <li key={g.slug}>
                <Link
                  href={`/guides/${g.slug}`}
                  className="border-mist hover:border-stone bg-paper rounded-card flex h-full flex-col gap-1.5 border p-5 transition-colors"
                >
                  <span className="font-serif text-h4 text-ink leading-snug">{g.title}</span>
                  <span className="text-body-sm text-stone leading-relaxed">{g.description}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-body-sm text-stone mt-6">
            <Link
              href="/guides"
              className="text-ink underline underline-offset-4 hover:text-madder"
            >
              All guides →
            </Link>
          </p>
        </div>
      </section>

      {/* Final CTA */}
      <section className="mx-auto max-w-[1080px] px-6 py-20 md:px-8 md:py-28">
        <div className="border-mist border-t pt-16">
          <h2 className="font-serif text-display text-ink mb-6 leading-tight tracking-[-1px] max-w-3xl">
            Ten minutes to a live shop.
          </h2>
          <p className="text-stone font-serif italic text-[18px] leading-relaxed mb-10 max-w-[620px]">
            Account → business basics → identity → bank. You can come back to any step.
          </p>
          <Button asChild size="lg">
            <Link href="/seller/signup/account">Start your shop</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
