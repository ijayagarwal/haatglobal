import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { ReferralShare } from "@/components/buyer/account/ReferralShare";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { discountCodes, referrals } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { ensureReferralCode } from "@/lib/offers/referral-actions";
import { REFERRAL_PARAM, REFERRAL_REWARD } from "@/lib/offers/referral-config";
import { siteInfo } from "@/lib/site-info";

export const metadata = { title: "Invite friends" };

/**
 * /account/referrals — the buyer's invite loop.
 *
 * The code is minted on first view rather than at signup: most accounts
 * never open this page, and a table full of unused codes is noise.
 */
export default async function AccountReferralsPage() {
  const profile = await requireUser("/account/referrals");
  const code = await ensureReferralCode(profile.id);

  const invited = await db
    .select({
      id: referrals.id,
      status: referrals.status,
      createdAt: referrals.createdAt,
      rewardedAt: referrals.rewardedAt,
    })
    .from(referrals)
    .where(eq(referrals.referrerUserId, profile.id))
    .orderBy(desc(referrals.createdAt))
    .limit(50);

  // Reward codes issued to this buyer, unredeemed ones first.
  const rewards = await db
    .select({
      id: discountCodes.id,
      code: discountCodes.code,
      value: discountCodes.value,
      kind: discountCodes.kind,
      endsAt: discountCodes.endsAt,
      active: discountCodes.active,
    })
    .from(discountCodes)
    .where(eq(discountCodes.assignedUserId, profile.id))
    .orderBy(desc(discountCodes.createdAt))
    .limit(20);

  const shareUrl = code ? `${siteInfo.url}/?${REFERRAL_PARAM}=${code}` : null;
  const rewardedCount = invited.filter((i) => i.status === "rewarded").length;

  return (
    <div>
      <header className="mb-6">
        <h2 className="font-serif text-h2 text-ink leading-tight">Invite friends</h2>
        <p className="text-body-sm text-stone mt-1 max-w-prose">
          Share your link. When someone you invite places their first order, you get{" "}
          {REFERRAL_REWARD.value}% off your next one — and they start with a welcome offer of their
          own.
        </p>
      </header>

      {shareUrl && code ? (
        <ReferralShare code={code} shareUrl={shareUrl} />
      ) : (
        <p className="border-mist bg-paper rounded-card text-body-sm text-stone border p-5">
          We couldn't mint your invite code just now — refresh and it'll be here.
        </p>
      )}

      {rewards.length > 0 && (
        <section className="mt-10">
          <h3 className="font-serif text-h3 text-ink mb-3">Your rewards</h3>
          <ul className="border-mist bg-paper rounded-card divide-mist divide-y border">
            {rewards.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
                <span className="text-body text-ink font-mono font-medium">{r.code}</span>
                <span className="text-caption text-stone">
                  {r.kind === "percent" ? `${r.value}% off` : `${r.value / 100} off`}
                  {r.endsAt && ` · use by ${formatDate(r.endsAt)}`}
                  {!r.active && " · used"}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-caption text-stone mt-2">Enter one of these at checkout.</p>
        </section>
      )}

      <section className="mt-10">
        <h3 className="font-serif text-h3 text-ink mb-3">
          Invites{invited.length > 0 && ` (${invited.length})`}
        </h3>
        {invited.length === 0 ? (
          <p className="border-mist bg-paper rounded-card text-body-sm text-stone border p-5">
            No one's joined through your link yet. Share it with someone who'd like what you've
            found here.
          </p>
        ) : (
          <>
            <ul className="border-mist bg-paper rounded-card divide-mist divide-y border">
              {invited.map((i) => (
                <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
                  {/* Deliberately anonymous: the referrer sees that someone
                      joined and whether it converted, never who they are. */}
                  <span className="text-body-sm text-ink">
                    Friend joined {formatDate(i.createdAt)}
                  </span>
                  <span
                    className={
                      i.status === "rewarded" ? "text-caption text-sage" : "text-caption text-stone"
                    }
                  >
                    {i.status === "rewarded"
                      ? `Rewarded${i.rewardedAt ? ` ${formatDate(i.rewardedAt)}` : ""}`
                      : i.status === "void"
                        ? "Closed"
                        : "Waiting on their first order"}
                  </span>
                </li>
              ))}
            </ul>
            {rewardedCount > 0 && (
              <p className="text-caption text-stone mt-2">
                {rewardedCount} of your invites turned into a reward.
              </p>
            )}
          </>
        )}
      </section>

      <p className="text-caption text-stone mt-8">
        <Link href="/help/contact" className="underline-offset-4 hover:underline">
          Questions about the programme?
        </Link>
      </p>
    </div>
  );
}
