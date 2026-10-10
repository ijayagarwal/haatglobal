import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Card } from "@/components/ui/Card";
import { updateAdCampaign } from "@/lib/ads/admin-actions";
import { loadCampaignForAdmin } from "@/lib/ads/queries";
import {
  AD_CHANNELS,
  campaignCost,
  canTransition,
  isAdChannel,
  trackedProductUrl,
} from "@/lib/ads/rules";
import { requireAdmin } from "@/lib/auth/session";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { bpsLabel } from "@/lib/settings/schema";
import { siteInfo } from "@/lib/site-info";

export const metadata = {
  title: "Campaign — Seller ads — Admin",
  robots: { index: false, follow: false },
};

const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });
const field =
  "border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none";

/**
 * /admin/ads/[campaignId] — one haat Ads campaign: the seller's request,
 * how to reach them, tracked links for the ads, and the next step's form.
 */
export default async function AdminAdCampaignPage({
  params,
}: {
  params: Promise<{ campaignId: string }>;
}) {
  await requireAdmin("/admin/ads");
  const { campaignId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(campaignId)) notFound();
  const detail = await loadCampaignForAdmin(campaignId);
  if (!detail) notFound();
  const { campaign: c } = detail;

  const requested = campaignCost({
    monthlyBudgetInrMinor: c.monthlyBudgetInrMinor,
    durationDays: c.durationDays,
    managementFeeBps: c.managementFeeBps,
    coInvestBps: c.coInvestBps,
  });
  const channels = c.channels.filter(isAdChannel);
  const can = (to: Parameters<typeof canTransition>[1]) => canTransition(c.status, to);
  const hidden = (intent: string) => (
    <>
      <input type="hidden" name="campaignId" value={c.id} />
      <input type="hidden" name="intent" value={intent} />
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      <header>
        <Link href="/admin/ads" className="text-body-sm text-stone hover:text-ink">
          ← Seller ads
        </Link>
        <p className="text-label text-stone mt-4 uppercase tracking-[2px]">
          {c.goal.replace("_", " ")} · {c.status.replace("_", " ")}
        </p>
        <h1 className="font-serif text-h1 mt-1 font-mono">{c.code}</h1>
        <p className="text-body-sm text-stone mt-2">
          Requested {formatDate(c.createdAt)} by {detail.sellerName ?? "—"}
          {detail.sellerCity ? ` · ${detail.sellerCity}` : ""}
          {detail.sellerState ? `, ${detail.sellerState}` : ""}
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <h2 className="font-serif text-h3 mb-3">The request</h2>
            <dl className="text-body-sm grid grid-cols-[160px_1fr] gap-x-4 gap-y-2">
              <dt className="text-stone">Monthly budget</dt>
              <dd>
                {inr(c.monthlyBudgetInrMinor)} × {c.durationDays} days → ad spend{" "}
                {inr(requested.adSpendInrMinor)}
              </dd>
              <dt className="text-stone">Terms (locked)</dt>
              <dd>
                fee {bpsLabel(c.managementFeeBps)} = {inr(requested.feeInrMinor)} · seller pays{" "}
                {inr(requested.sellerPaysInrMinor)}
                {c.coInvestBps > 0
                  ? ` · haat adds ${bpsLabel(c.coInvestBps)} = ${inr(requested.haatAddsInrMinor)}`
                  : ""}
              </dd>
              <dt className="text-stone">Markets</dt>
              <dd>{c.markets.join(", ")}</dd>
              <dt className="text-stone">Channels</dt>
              <dd>{c.channels.join(", ")}</dd>
              <dt className="text-stone">Preferred start</dt>
              <dd>{c.preferredStartOn ? formatDate(c.preferredStartOn) : "Flexible"}</dd>
              <dt className="text-stone">Seller's note</dt>
              <dd className="whitespace-pre-line">{c.sellerNote ?? "—"}</dd>
            </dl>
          </Card>

          <Card>
            <h2 className="font-serif text-h3 mb-1">Pieces & tracked links</h2>
            <p className="text-caption text-stone mb-4">
              Use these links in the ads — the UTM tags tie visits and orders to {c.code}.
            </p>
            <ul className="flex flex-col gap-4">
              {detail.products.map((p) => (
                <li key={p.id} className="border-mist border-b pb-4 last:border-0 last:pb-0">
                  <Link
                    href={`/products/${p.slug}`}
                    className="text-ink font-medium hover:underline"
                    target="_blank"
                  >
                    {p.title}
                  </Link>
                  <ul className="mt-2 flex flex-col gap-1">
                    {(channels.length > 0 ? channels : [...AD_CHANNELS].slice(0, 1)).map((ch) => (
                      <li key={ch} className="text-caption text-stone flex gap-2">
                        <span className="w-20 shrink-0">{ch}</span>
                        <code className="text-ink min-w-0 break-all font-mono">
                          {trackedProductUrl(siteInfo.url, p.slug, c.code, ch)}
                        </code>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </Card>

          {(can("proposed") || c.status === "proposed") && (
            <Card>
              <h2 className="font-serif text-h3 mb-1">
                {c.status === "proposed" ? "Revise the plan" : "Send the plan"}
              </h2>
              <p className="text-caption text-stone mb-4">
                The seller sees this in their studio and approves it. Prefilled with what they asked
                for, at the locked fee.
              </p>
              {c.status === "proposed" && !can("proposed") ? (
                <p className="text-body-sm text-stone">
                  Plan sent {c.proposedAt ? formatDate(c.proposedAt) : ""} — waiting for the seller.
                  If they ask for changes it comes back here to revise.
                </p>
              ) : (
                <ActionForm action={updateAdCampaign} className="flex flex-col gap-3">
                  {hidden("propose")}
                  <label className="text-body-sm flex flex-col gap-1">
                    Plan (channels, audience, creative, timing)
                    <textarea
                      name="planText"
                      rows={7}
                      defaultValue={c.planText ?? ""}
                      className={field}
                      required
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-body-sm flex flex-col gap-1">
                      Total ad spend (₹)
                      <input
                        name="proposedBudgetRupees"
                        inputMode="numeric"
                        defaultValue={Math.round(
                          (c.proposedBudgetInrMinor ?? requested.adSpendInrMinor) / 100,
                        )}
                        className={field}
                      />
                    </label>
                    <label className="text-body-sm flex flex-col gap-1">
                      Team fee (₹) — blank = {bpsLabel(c.managementFeeBps)}
                      <input
                        name="proposedFeeRupees"
                        inputMode="numeric"
                        defaultValue={
                          c.proposedFeeInrMinor !== null
                            ? Math.round(c.proposedFeeInrMinor / 100)
                            : ""
                        }
                        className={field}
                      />
                    </label>
                    <label className="text-body-sm flex flex-col gap-1">
                      Starts
                      <input
                        type="date"
                        name="startsOn"
                        defaultValue={c.startsOn ?? c.preferredStartOn ?? ""}
                        className={field}
                      />
                    </label>
                    <label className="text-body-sm flex flex-col gap-1">
                      Ends
                      <input
                        type="date"
                        name="endsOn"
                        defaultValue={c.endsOn ?? ""}
                        className={field}
                      />
                    </label>
                  </div>
                  <div>
                    <SubmitButton size="md" pendingLabel="Sending…">
                      Send plan to the seller
                    </SubmitButton>
                  </div>
                </ActionForm>
              )}
            </Card>
          )}

          {(c.status === "live" || c.status === "completed") && (
            <Card>
              <h2 className="font-serif text-h3 mb-1">Results</h2>
              <p className="text-caption text-stone mb-4">
                From the ad platforms and haat analytics (UTM {c.code.toLowerCase()}). The seller
                sees these.
              </p>
              <ActionForm action={updateAdCampaign} className="flex flex-col gap-3">
                {hidden("results")}
                <div className="grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      [
                        "spendRupees",
                        "Spent (₹)",
                        c.spendInrMinor !== null ? c.spendInrMinor / 100 : "",
                      ],
                      ["impressions", "Views", c.impressions ?? ""],
                      ["clicks", "Clicks", c.clicks ?? ""],
                      ["orders", "Orders", c.orders ?? ""],
                      [
                        "salesRupees",
                        "Sales (₹)",
                        c.salesInrMinor !== null ? c.salesInrMinor / 100 : "",
                      ],
                    ] as const
                  ).map(([name, label, value]) => (
                    <label key={name} className="text-body-sm flex flex-col gap-1">
                      {label}
                      <input
                        name={name}
                        inputMode="numeric"
                        defaultValue={value}
                        className={field}
                      />
                    </label>
                  ))}
                </div>
                <label className="text-body-sm flex flex-col gap-1">
                  Note for the seller (what worked, what's next)
                  <textarea
                    name="resultsNote"
                    rows={3}
                    defaultValue={c.resultsNote ?? ""}
                    className={field}
                  />
                </label>
                <div>
                  <SubmitButton size="md">Save results</SubmitButton>
                </div>
              </ActionForm>
            </Card>
          )}
        </div>

        <aside className="flex flex-col gap-6">
          <Card>
            <h2 className="font-serif text-h4 mb-3">Seller contact</h2>
            <dl className="text-body-sm flex flex-col gap-1">
              <dt className="text-stone">Prefers</dt>
              <dd className="capitalize">{c.contactMethod ?? "—"}</dd>
              <dt className="text-stone mt-2">Phone</dt>
              <dd>{c.contactPhone ?? detail.accountPhone ?? "—"}</dd>
              <dt className="text-stone mt-2">Email</dt>
              <dd className="break-all">{detail.contactEmail ?? "—"}</dd>
              <dt className="text-stone mt-2">Name</dt>
              <dd>{detail.sellerPersonalName ?? "—"}</dd>
            </dl>
          </Card>

          <Card>
            <h2 className="font-serif text-h4 mb-3">Next step</h2>
            <div className="flex flex-col gap-4">
              {can("in_review") && c.status === "requested" && (
                <ActionForm action={updateAdCampaign}>
                  {hidden("review")}
                  <SubmitButton variant="secondary">Start planning</SubmitButton>
                </ActionForm>
              )}

              {(c.status === "approved" || c.status === "live") && (
                <ActionForm action={updateAdCampaign} className="flex flex-col gap-2">
                  {hidden("payment")}
                  <p className="text-body-sm font-medium">Budget received</p>
                  <input
                    name="amountPaidRupees"
                    inputMode="numeric"
                    placeholder="Amount (₹)"
                    defaultValue={c.amountPaidInrMinor !== null ? c.amountPaidInrMinor / 100 : ""}
                    className={field}
                  />
                  <input
                    name="paymentRef"
                    placeholder="UTR / reference"
                    defaultValue={c.paymentRef ?? ""}
                    className={field}
                  />
                  <SubmitButton variant="secondary">Record payment</SubmitButton>
                </ActionForm>
              )}

              {can("live") && (
                <ActionForm action={updateAdCampaign} className="flex flex-col gap-2">
                  {hidden("live")}
                  {(c.amountPaidInrMinor ?? 0) <= 0 && (
                    <label className="text-caption text-stone flex items-center gap-2">
                      <input type="checkbox" name="launchUnpaid" className="accent-ink h-4 w-4" />
                      Launch before payment
                    </label>
                  )}
                  <SubmitButton>Mark live</SubmitButton>
                </ActionForm>
              )}

              {can("completed") && (
                <ActionForm
                  action={updateAdCampaign}
                  confirm="Mark this campaign finished? The seller is told their results are in."
                >
                  {hidden("complete")}
                  <SubmitButton variant="secondary">Mark finished</SubmitButton>
                </ActionForm>
              )}

              {can("declined") && (
                <details>
                  <summary className="text-body-sm text-stone cursor-pointer">Decline…</summary>
                  <ActionForm action={updateAdCampaign} className="mt-2 flex flex-col gap-2">
                    {hidden("decline")}
                    <textarea
                      name="declineReason"
                      rows={3}
                      placeholder="Shown to the seller — why, and what would work instead"
                      className={field}
                    />
                    <SubmitButton variant="secondary">Decline request</SubmitButton>
                  </ActionForm>
                </details>
              )}

              {c.amountPaidInrMinor !== null && c.paidAt && (
                <p className="text-caption text-stone">
                  Paid {inr(c.amountPaidInrMinor)} on {formatDate(c.paidAt)} · {c.paymentRef}
                </p>
              )}
              {c.declineReason && (
                <p className="text-caption text-stone">Declined: {c.declineReason}</p>
              )}
            </div>
          </Card>

          <Card>
            <h2 className="font-serif text-h4 mb-2">Team note</h2>
            <ActionForm action={updateAdCampaign} className="flex flex-col gap-2">
              {hidden("note")}
              <textarea
                name="adminNote"
                rows={4}
                defaultValue={c.adminNote ?? ""}
                placeholder="Internal — never shown to the seller"
                className={field}
              />
              <SubmitButton variant="ghost">Save note</SubmitButton>
            </ActionForm>
          </Card>
        </aside>
      </div>
    </div>
  );
}
