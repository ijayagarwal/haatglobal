import { eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GstForm } from "@/components/seller/GstForm";
import { IecForm } from "@/components/seller/IecForm";
import { Button } from "@/components/ui/Button";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers } from "@/lib/db/schema";
import { ensureSellerSetup, isSellerOnboarded } from "@/lib/seller/onboarding";

export const metadata = { title: "GST & IEC (optional)" };

/**
 * Step 4 — Both GST and IEC are optional. The seller can verify either,
 * both, or neither. None of them block the Continue button (the spec
 * permits a seller to remain at the New tier indefinitely). The page is
 * explicit about what each unlocks so the seller can make the call
 * deliberately.
 *
 * There is no "skip" action in the codebase — skipping is just clicking
 * Continue without filling either form. That keeps the flow honest: there
 * is no penalty state to reverse if a seller adds GST later from settings.
 */
export default async function GstStepPage() {
  const profile = await requireUser("/seller/signup/gst");
  await ensureSellerSetup(profile.id);

  const [seller] = await db.select().from(sellers).where(eq(sellers.userId, profile.id)).limit(1);
  if (seller && isSellerOnboarded(seller)) redirect("/seller");

  const hasNeither = !seller?.gstVerified && !seller?.iecVerified;

  return (
    <div>
      <h1 className="font-serif text-h1 mb-2">GST & export licence</h1>
      <p className="text-body text-stone mb-8">
        Both are optional. Adding them now unlocks faster payouts and the haat verified tier sooner.
        You can always add them later from your seller settings.
      </p>

      <div className="flex flex-col gap-6">
        <section>
          <header className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="font-serif text-h3">GSTIN</h2>
            <p className="text-caption text-stone">For sellers registered under GST.</p>
          </header>
          <div className="rounded-card border-mist bg-paper border p-5">
            <GstForm
              alreadyVerified={Boolean(seller?.gstVerified)}
              existingGst={seller?.gstNumber ?? null}
            />
          </div>
        </section>

        <section>
          <header className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="font-serif text-h3">IEC (Import Export Code)</h2>
            <p className="text-caption text-stone">Required by DGFT for cross-border trade.</p>
          </header>
          <div className="rounded-card border-mist bg-paper border p-5">
            <IecForm
              alreadyVerified={Boolean(seller?.iecVerified)}
              existingIec={seller?.iecCode ?? null}
            />
          </div>
        </section>

        <div className="border-amber/40 bg-amber-l/30 rounded-card border p-4">
          <p className="text-body-sm text-ink">
            <strong>Tier note.</strong>{" "}
            {hasNeither
              ? "Without GST or IEC you'll start at the New tier. Sellers move to haat verified after 5 successful orders + at least one of these on file."
              : "Good. You're on track for haat verified after your first 5 successful orders."}
          </p>
        </div>
      </div>

      <div className="mt-10 flex items-center justify-between">
        <Link
          href="/seller/signup/identity"
          className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
        >
          Back
        </Link>
        <Button asChild size="lg">
          <Link href="/seller/signup/bank">
            {hasNeither ? "Skip for now — continue" : "Continue to bank"}
          </Link>
        </Button>
      </div>
    </div>
  );
}
