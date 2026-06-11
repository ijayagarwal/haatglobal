import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { getProfile } from "@/lib/auth/session";
import { siteInfo } from "@/lib/site-info";

export const metadata = { title: "Source from India — haat trade" };

/**
 * B2B landing — Plan P5.C018.
 *
 * Signed-in B2B buyer → /b2b/dashboard. Everyone else gets the
 * procurement pitch + early-access ask (self-serve B2B
 * onboarding is invite-only at MVP — see /b2b CTA below).
 */
export default async function B2BLandingPage() {
  const profile = await getProfile();
  if (profile?.type === "b2b_buyer") redirect("/b2b/dashboard");

  return (
    <main className="mx-auto max-w-[1080px] px-6 py-16 md:px-8 md:py-24">
      <p className="text-label text-indigo mb-4 uppercase tracking-[2px]">haat trade</p>
      <h1 className="font-serif text-h1 md:text-display max-w-2xl leading-[1.05] tracking-[-1px]">
        Source authentic Indian goods, at scale.
      </h1>
      <p className="text-body-lg text-stone mt-6 max-w-xl leading-relaxed">
        Submit a request for quote, compare bids from audited trade-tier sellers, order a sample,
        then commit to bulk — all in one place.
      </p>

      <div className="border-mist bg-bone-d mt-12 rounded-card border px-6 py-8 md:px-8 md:py-10 max-w-2xl">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">
          Early access, by invitation
        </p>
        <h2 className="font-serif text-h3 text-ink mb-3 leading-tight">
          haat trade is opening to its first cohort of buyers.
        </h2>
        <p className="text-body text-stone mb-6 max-w-prose leading-relaxed">
          We're onboarding business buyers manually for the launch cohort so every match is a good
          one. Write to us with what you're sourcing — quantity, target market, and any
          certifications you need — and we'll get you set up with an account and a curated shortlist
          of trade-tier sellers.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <Button asChild variant="primary-indigo">
            <a
              href={`mailto:${siteInfo.email}?subject=haat%20trade%20%E2%80%94%20early%20access%20request`}
            >
              Email us about a sourcing project
            </a>
          </Button>
          <Link
            href="/contact"
            className="text-body-sm text-stone hover:text-ink transition-colors underline-offset-4 hover:underline"
          >
            Or use the contact page
          </Link>
        </div>
      </div>

      <p className="text-caption text-stone mt-10 max-w-prose">
        Already onboarded?{" "}
        <Link
          href="/login?next=/b2b/dashboard"
          className="text-ink underline underline-offset-4 hover:text-madder"
        >
          Sign in to your trade dashboard
        </Link>
        .
      </p>
    </main>
  );
}
