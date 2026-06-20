import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TierBadge } from "@/components/brand/TierBadge";
import { Button } from "@/components/ui/Button";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers, users } from "@/lib/db/schema";
import { sendSellerSignupCompleteEmail } from "@/lib/email/senders";
import { recordSellerEvent } from "@/lib/seller/audit";
import { ensureSellerSetup } from "@/lib/seller/onboarding";
import { computeTier, nextTierHint, TIER_LABELS } from "@/lib/seller/tier";

export const metadata = { title: "You're a haat seller" };

/**
 * Step "complete" — celebration page + one-time finalisation.
 *
 * Finalisation runs once: the first time this page is reached with the
 * bank step verified. It (a) recomputes and persists the tier, (b) stamps
 * sellers.onboarding_completed_at, (c) sends the completion email, (d)
 * writes an audit-log entry. A refresh re-renders but doesn't repeat the
 * side effects (guarded by onboarding_completed_at).
 *
 * If the seller arrives here without the bank step done we bounce them
 * back — the onboarding ledger stays honest.
 */
export default async function CompletePage() {
  const profile = await requireUser("/seller/signup/complete");
  await ensureSellerSetup(profile.id);

  const [seller] = await db.select().from(sellers).where(eq(sellers.userId, profile.id)).limit(1);

  if (!seller || !seller.bankAccountId) {
    redirect("/seller/signup/bank");
  }

  // First arrival — run the side effects.
  if (!seller.onboardingCompletedAt) {
    const newTier = computeTier(seller);
    await db
      .update(sellers)
      .set({ tier: newTier, onboardingCompletedAt: new Date() })
      .where(eq(sellers.id, seller.id));

    const [userRow] = await db
      .select({ email: users.email, name: users.name })
      .from(users)
      .where(eq(users.id, profile.id))
      .limit(1);

    const hint = nextTierHint({ ...seller, tier: newTier });
    if (userRow?.email) {
      await sendSellerSignupCompleteEmail({
        to: userRow.email,
        sellerId: seller.id,
        name: userRow.name ?? seller.businessName ?? undefined,
        tierLabel: TIER_LABELS[newTier],
        nextHint: hint?.sentence ?? null,
      });
    }

    const reqHeaders = await headers();
    await recordSellerEvent({
      actorId: profile.id,
      sellerId: seller.id,
      action: "seller.onboarding_complete",
      ip: reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      userAgent: reqHeaders.get("user-agent"),
      payload: {
        tier: newTier,
        aadhaarVerified: seller.aadhaarVerified,
        panVerified: seller.panVerified,
        gstVerified: seller.gstVerified,
        iecVerified: seller.iecVerified,
      },
    });

    // Mutate the in-memory copy so the render below paints the right tier
    // without re-reading the DB.
    seller.tier = newTier;
  }

  const hint = nextTierHint(seller);

  return (
    <div>
      <p className="text-label text-stone mb-3 uppercase tracking-[2px]">All set</p>
      <h1 className="font-serif text-display text-ink mb-3 leading-[1.05] tracking-[-1px]">
        You're a haat seller.
      </h1>
      <p className="text-stone font-serif italic text-[20px] leading-relaxed mb-10 max-w-prose">
        Thanks for setting up. We review every new seller before listings go live — usually within
        24 hours. Add your products now so you're ready the moment we approve you; we'll email you
        when it's done.
      </p>

      <div className="border-mist bg-paper rounded-card border p-6 mb-8">
        <div className="flex items-center gap-3 mb-3">
          <span className="text-label text-stone uppercase tracking-[1.5px]">Current tier</span>
          <TierBadge tier={seller.tier} />
        </div>
        {hint ? (
          <p className="text-body text-stone leading-relaxed">{hint.sentence}</p>
        ) : (
          <p className="text-body text-stone leading-relaxed">
            You're at the top tier. From here it's about consistency — keep delivering on time.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <Button asChild size="lg">
          <Link href="/seller/listings/new">Add your first product</Link>
        </Button>
        <Link
          href="/seller"
          className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
        >
          Take a look at the dashboard first
        </Link>
      </div>
    </div>
  );
}
