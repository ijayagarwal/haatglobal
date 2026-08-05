import { count, desc, eq } from "drizzle-orm";
import { OfferCreateForm } from "@/components/admin/OfferCreateForm";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { discountCodes, discountRedemptions, referrals } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { setDiscountCodeActive } from "@/lib/offers/admin-actions";
import { REFERRAL_REWARD } from "@/lib/offers/referral-config";

export const metadata = { title: "Offers · Admin" };
export const dynamic = "force-dynamic";

/**
 * /admin/offers — every discount buyers can be given, in one place.
 *
 * Personal referral rewards are listed separately from campaign codes: they
 * are issued automatically, belong to one buyer, and would otherwise flood
 * the campaign list as the programme runs.
 */
export default async function AdminOffersPage() {
  await requireAdmin("/admin/offers");

  const codes = await db
    .select({
      id: discountCodes.id,
      code: discountCodes.code,
      description: discountCodes.description,
      kind: discountCodes.kind,
      value: discountCodes.value,
      currency: discountCodes.currency,
      newBuyersOnly: discountCodes.newBuyersOnly,
      maxRedemptions: discountCodes.maxRedemptions,
      endsAt: discountCodes.endsAt,
      active: discountCodes.active,
      assignedUserId: discountCodes.assignedUserId,
      createdAt: discountCodes.createdAt,
      redemptions: db.$count(
        discountRedemptions,
        eq(discountRedemptions.discountCodeId, discountCodes.id),
      ),
    })
    .from(discountCodes)
    .orderBy(desc(discountCodes.createdAt))
    .limit(200);

  const campaigns = codes.filter((c) => c.assignedUserId === null);
  const personal = codes.filter((c) => c.assignedUserId !== null);

  const [referralTotals] = await db.select({ n: count() }).from(referrals);
  const [rewardedTotals] = await db
    .select({ n: count() })
    .from(referrals)
    .where(eq(referrals.status, "rewarded"));

  return (
    <div className="mx-auto max-w-5xl px-6 py-10 md:px-8">
      <header className="mb-8">
        <p className="text-label text-stone mb-2 uppercase tracking-[2px]">Growth</p>
        <h1 className="font-serif text-h1 text-ink mb-2">Offers &amp; referrals</h1>
        <p className="text-body text-stone max-w-prose">
          Discount codes buyers can enter at checkout. A discount comes off the goods subtotal only
          — never shipping, duty or tax, which we owe onward regardless.
        </p>
      </header>

      <section className="border-mist bg-paper rounded-card mb-10 border p-5">
        <h2 className="font-serif text-h4 text-ink mb-1">Referral programme</h2>
        <p className="text-body-sm text-stone">
          Every buyer can invite friends from their account. When an invited friend's first order
          goes through, the referrer is automatically issued a personal{" "}
          <strong className="text-ink">{REFERRAL_REWARD.value}% off</strong> code, valid{" "}
          {REFERRAL_REWARD.validForDays} days and usable once.
        </p>
        <p className="text-caption text-stone mt-3">
          {referralTotals?.n ?? 0} invite{(referralTotals?.n ?? 0) === 1 ? "" : "s"} attributed ·{" "}
          {rewardedTotals?.n ?? 0} rewarded
        </p>
      </section>

      <section className="mb-12">
        <h2 className="font-serif text-h3 text-ink mb-4">Create a code</h2>
        <OfferCreateForm />
      </section>

      <section className="mb-12">
        <h2 className="font-serif text-h3 text-ink mb-4">
          Campaign codes{campaigns.length > 0 && ` (${campaigns.length})`}
        </h2>
        {campaigns.length === 0 ? (
          <p className="border-mist bg-paper rounded-card text-body-sm text-stone border p-6">
            No codes yet. Create one above — a first-order welcome offer is the usual starting
            point.
          </p>
        ) : (
          <ul className="border-mist bg-paper rounded-card divide-mist divide-y border">
            {campaigns.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="text-body text-ink font-mono font-medium">
                    {c.code}
                    {!c.active && <span className="text-stone ms-2 font-sans">· paused</span>}
                  </p>
                  <p className="text-caption text-stone mt-0.5">
                    {c.kind === "percent"
                      ? `${c.value}% off`
                      : `${c.value / 100} ${c.currency} off`}
                    {c.newBuyersOnly && " · first order only"}
                    {c.maxRedemptions && ` · ${c.redemptions}/${c.maxRedemptions} used`}
                    {!c.maxRedemptions && ` · ${c.redemptions} used`}
                    {c.endsAt && ` · ends ${formatDate(c.endsAt)}`}
                  </p>
                  {c.description && (
                    <p className="text-caption text-stone/80 mt-0.5">{c.description}</p>
                  )}
                </div>
                <form action={setDiscountCodeActive}>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="active" value={c.active ? "false" : "true"} />
                  <button
                    type="submit"
                    className="border-mist text-stone hover:border-ink hover:text-ink rounded-xs border px-3 py-1.5 text-body-sm transition-colors"
                  >
                    {c.active ? "Pause" : "Resume"}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {personal.length > 0 && (
        <section>
          <h2 className="font-serif text-h3 text-ink mb-1">Referral rewards issued</h2>
          <p className="text-body-sm text-stone mb-4">
            Personal codes, generated automatically. Each belongs to one buyer.
          </p>
          <ul className="border-mist bg-paper rounded-card divide-mist divide-y border">
            {personal.slice(0, 50).map((c) => (
              <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
                <span className="text-body-sm text-ink font-mono">{c.code}</span>
                <span className="text-caption text-stone">
                  {c.kind === "percent" ? `${c.value}% off` : `${c.value / 100} ${c.currency}`} ·{" "}
                  {c.redemptions > 0 ? "redeemed" : "unused"} · {formatDate(c.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
