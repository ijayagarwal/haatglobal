import { approveAdPlan, cancelAdCampaign, requestPlanChanges } from "@/lib/ads/actions";
import { sellerCanApprove, sellerCanCancel } from "@/lib/ads/rules";
import type { AdCampaign } from "@/lib/db/schema";
import { formatCurrency, formatDate, formatNumber } from "@/lib/i18n/format";
import { t } from "@/lib/i18n/t";
import { goalLabel, statusLabel, statusTone } from "./labels";

const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

/**
 * One campaign in the seller's list: what was asked, where it stands, and —
 * when the team has written a plan — the plan with Approve / Ask for
 * changes / Withdraw. Results show once the campaign is running.
 */
export function CampaignCard({
  campaign: c,
  productTitles,
}: {
  campaign: AdCampaign;
  productTitles: string[];
}) {
  const paid = (c.amountPaidInrMinor ?? 0) > 0;
  const hasResults =
    c.resultsUpdatedAt !== null &&
    [c.spendInrMinor, c.impressions, c.clicks, c.orders, c.salesInrMinor].some((v) => v !== null);

  return (
    <article className="border-mist bg-paper rounded-card border p-5 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-caption text-stone font-mono">{c.code}</p>
          <h3 className="font-serif text-h3 text-ink">{goalLabel(c.goal)}</h3>
          <p className="text-body-sm text-stone mt-1">
            {t("ads.perMonthFor", { budget: inr(c.monthlyBudgetInrMinor), days: c.durationDays })}
            {" · "}
            {formatDate(c.createdAt)}
          </p>
        </div>
        <span
          className={`rounded-pill text-caption border px-3 py-1 font-medium ${statusTone(c.status)}`}
        >
          {statusLabel(c.status)}
        </span>
      </header>

      {productTitles.length > 0 && (
        <p className="text-body-sm text-ink mt-3 line-clamp-2">{productTitles.join(" · ")}</p>
      )}

      {c.status === "declined" && c.declineReason && (
        <p className="text-body-sm text-ink bg-bone-d rounded-card mt-4 p-4">
          <span className="text-stone">{t("ads.declinedBecause")}: </span>
          {c.declineReason}
        </p>
      )}

      {c.planText &&
        (c.status === "proposed" || c.status === "approved" || c.status === "live") && (
          <section className="border-mist mt-5 border-t pt-5">
            <h4 className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
              {t("ads.planTitle")}
            </h4>
            <p className="text-body-sm text-ink whitespace-pre-line">{c.planText}</p>
            <dl className="text-body-sm mt-4 grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1 tabular-nums">
              {c.proposedBudgetInrMinor !== null && (
                <>
                  <dt className="text-stone">{t("ads.planSpend")}</dt>
                  <dd className="text-ink text-end">{inr(c.proposedBudgetInrMinor)}</dd>
                </>
              )}
              {c.proposedFeeInrMinor !== null && (
                <>
                  <dt className="text-stone">{t("ads.planFee")}</dt>
                  <dd className="text-ink text-end">{inr(c.proposedFeeInrMinor)}</dd>
                </>
              )}
              {c.proposedBudgetInrMinor !== null && (
                <>
                  <dt className="text-ink font-medium">{t("ads.planTotal")}</dt>
                  <dd className="text-ink text-end font-medium">
                    {inr(c.proposedBudgetInrMinor + (c.proposedFeeInrMinor ?? 0))}
                  </dd>
                </>
              )}
            </dl>
            {c.startsOn && c.endsOn && (
              <p className="text-caption text-stone mt-2">
                {t("ads.planDates", { start: formatDate(c.startsOn), end: formatDate(c.endsOn) })}
              </p>
            )}
          </section>
        )}

      {c.status === "approved" && (
        <p className="text-body-sm text-ink bg-bone-d rounded-card mt-4 p-4">
          {paid && c.paidAt
            ? t("ads.paidOn", { date: formatDate(c.paidAt), ref: c.paymentRef ?? "—" })
            : t("ads.awaitingPayment")}
        </p>
      )}

      {hasResults && (
        <section className="border-mist mt-5 border-t pt-5">
          <h4 className="text-label text-stone mb-3 uppercase tracking-[1.5px]">
            {t("ads.resultsTitle")}
          </h4>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Stat
              label={t("ads.resultsSpend")}
              value={c.spendInrMinor !== null ? inr(c.spendInrMinor) : "—"}
            />
            <Stat
              label={t("ads.resultsImpressions")}
              value={c.impressions !== null ? formatNumber(c.impressions) : "—"}
            />
            <Stat
              label={t("ads.resultsClicks")}
              value={c.clicks !== null ? formatNumber(c.clicks) : "—"}
            />
            <Stat
              label={t("ads.resultsOrders")}
              value={c.orders !== null ? formatNumber(c.orders) : "—"}
            />
            <Stat
              label={t("ads.resultsSales")}
              value={c.salesInrMinor !== null ? inr(c.salesInrMinor) : "—"}
            />
          </dl>
          {c.resultsNote && (
            <p className="text-body-sm text-ink mt-3 whitespace-pre-line">{c.resultsNote}</p>
          )}
          {c.resultsUpdatedAt && (
            <p className="text-caption text-stone mt-2">
              {t("ads.resultsUpdated", { date: formatDate(c.resultsUpdatedAt) })}
            </p>
          )}
        </section>
      )}

      {(sellerCanApprove(c.status) || sellerCanCancel(c.status, paid)) && (
        <footer className="border-mist mt-5 flex flex-wrap items-start gap-3 border-t pt-5">
          {sellerCanApprove(c.status) && (
            <form action={approveAdPlan}>
              <input type="hidden" name="campaignId" value={c.id} />
              <button
                type="submit"
                className="bg-ink text-paper hover:bg-ink/90 rounded-button text-body-sm px-4 py-2 font-medium"
              >
                {t("ads.approve")}
              </button>
            </form>
          )}
          {sellerCanApprove(c.status) && (
            <details className="group">
              <summary className="border-mist text-ink hover:border-ink rounded-button text-body-sm cursor-pointer list-none border px-4 py-2">
                {t("ads.askChanges")}
              </summary>
              <form action={requestPlanChanges} className="mt-3 flex max-w-md flex-col gap-2">
                <input type="hidden" name="campaignId" value={c.id} />
                <textarea
                  name="note"
                  rows={3}
                  maxLength={1000}
                  required
                  placeholder={t("ads.askChangesPlaceholder")}
                  className="border-mist bg-paper text-body-sm rounded-xs border p-3"
                />
                <button
                  type="submit"
                  className="border-ink text-ink rounded-button text-body-sm self-start border px-4 py-2"
                >
                  {t("ads.askChanges")}
                </button>
              </form>
            </details>
          )}
          {sellerCanCancel(c.status, paid) && (
            <form action={cancelAdCampaign} className="ms-auto">
              <input type="hidden" name="campaignId" value={c.id} />
              <button
                type="submit"
                className="text-stone hover:text-brick text-body-sm px-2 py-2 underline-offset-4 hover:underline"
              >
                {t("ads.withdraw")}
              </button>
            </form>
          )}
        </footer>
      )}
    </article>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-bone-d rounded-card p-3">
      <dt className="text-caption text-stone">{label}</dt>
      <dd className="font-serif text-h4 text-ink tabular-nums">{value}</dd>
    </div>
  );
}
