import { eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { b2bProfiles, categories } from "@/lib/db/schema";
import { OnboardingWizard } from "./OnboardingWizard";

export const metadata = {
  title: "Tell us what you source",
  robots: { index: false, follow: false },
};

/**
 * /business/onboarding — Plan P5.C017.
 *
 * Three-question wizard:
 *   1. Categories you source (multi-select from the curated taxonomy)
 *   2. Typical order quantity band
 *   3. Countries you sell into (multi-select ISO-2)
 *
 * Lands the buyer at /b2b on submit. Re-runnable from the dashboard
 * if their sourcing focus changes.
 */
export default async function BusinessOnboardingPage() {
  const profile = await requireB2BBuyer("/business/onboarding");

  const [b2b] = await db
    .select()
    .from(b2bProfiles)
    .where(eq(b2bProfiles.userId, profile.id))
    .limit(1);
  if (!b2b) redirect("/business/register");

  const categoryRows = await db
    .select({
      slug: categories.slug,
      nameEn: categories.nameEn,
    })
    .from(categories);

  return (
    <main className="mx-auto max-w-[720px] px-6 py-12 md:px-8 md:py-16">
      <Link
        href="/b2b"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to haat trade
      </Link>

      <header className="mb-8">
        <p className="text-label text-indigo mb-3 uppercase tracking-[2px]">Step 2 of 2</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          What do you source?
        </h1>
        <p className="text-body text-stone mt-3">
          Three quick answers. Sellers see this when haat matches them to your RFQs — the better we
          know you, the better the matches.
        </p>
      </header>

      <OnboardingWizard
        availableCategories={categoryRows.map((c) => ({ slug: c.slug, label: c.nameEn }))}
        existing={b2b.sourcingInterests ?? null}
      />
    </main>
  );
}
