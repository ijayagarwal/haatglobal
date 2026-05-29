import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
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
      body: "Buyers in the US, UK, EU, GCC, Canada, Australia and Singapore — discovering your work in English, Hindi, Arabic, French, German, and Spanish as we add bundles.",
    },
    {
      title: "We handle the export plumbing",
      body: "Duty calculation, customs paperwork, carrier booking, currency conversion, return handling. You pack the box. We move it.",
    },
    {
      title: "Paid in INR, on schedule",
      body: "Funds sit in escrow until delivery confirms. Payouts to your Indian bank in three to ten days depending on tier. Transparent commission. No surprise deductions.",
    },
    {
      title: "AI helps you list",
      body: "Upload photos, type a few words, our listing creator drafts the title, description, HS code, and price band. You review and publish. Under a minute, most of the time.",
    },
  ];

  const tiers = [
    { name: "New", note: "Just verified. Your account is live." },
    { name: "Verified", note: "After 5 successful orders + KYC complete." },
    { name: "Trade", note: "For export-ready sellers. RFQs from global buyers." },
  ];

  return (
    <main>
      {/* Hero */}
      <section className="bg-bone-d">
        <div className="mx-auto max-w-[1080px] px-6 py-20 md:px-8 md:py-32">
          <p className="text-label text-stone mb-4 uppercase tracking-[2px]">
            Sell on {siteInfo.brandName}
          </p>
          <h1 className="font-serif text-hero text-ink max-w-3xl leading-[0.95] tracking-[-2.5px] mb-8">
            Your craft, in front of the world.
          </h1>
          <p className="text-stone font-serif italic text-[22px] leading-relaxed max-w-[620px] mb-10">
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

      {/* Tiers */}
      <section className="bg-bone-d">
        <div className="mx-auto max-w-[1080px] px-6 py-20 md:px-8 md:py-28">
          <h2 className="font-serif text-display text-ink mb-4 leading-tight tracking-[-1px]">
            Three tiers, one path.
          </h2>
          <p className="text-stone font-serif italic text-[18px] leading-relaxed mb-12 max-w-[620px]">
            You start at New the moment your account is verified. You move up by selling well.
          </p>
          <div className="grid gap-6 md:grid-cols-3">
            {tiers.map((t) => (
              <div key={t.name} className="bg-paper border-mist rounded-[6px] border p-6 md:p-7">
                <p className="text-label text-stone mb-2 uppercase tracking-[2px]">{t.name}</p>
                <p className="text-body text-ink leading-relaxed">{t.note}</p>
              </div>
            ))}
          </div>
          <p className="text-body-sm text-stone mt-8 max-w-prose">
            A full pricing-and-tiers breakdown — payout schedules, commission rates, what unlocks at
            each level — lands as we approach launch.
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
