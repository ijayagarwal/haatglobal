import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Card } from "@/components/ui/Card";
import { saveAdsSettings, saveEconomicsSettings } from "@/lib/admin/settings-actions";
import { requireAdmin } from "@/lib/auth/session";
import { formatCurrency } from "@/lib/i18n/format";
import { listPriceFromSellerPrice } from "@/lib/pricing/markup";
import { getSettingsMany } from "@/lib/settings";
import { bpsLabel } from "@/lib/settings/schema";

export const metadata = { title: "Economics — Admin", robots: { index: false, follow: false } };

const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

/**
 * /admin/settings — the marketplace's money levers, and what they mean for
 * one sale. Changing the margin reprices the catalogue immediately.
 */
export default async function AdminEconomicsPage() {
  await requireAdmin("/admin/settings");
  const { pricing, ambassadors, payouts, ads } = await getSettingsMany(
    "pricing",
    "ambassadors",
    "payouts",
    "ads",
  );

  // Worked example on a ₹1,000 seller price.
  const seller = 1_000_00;
  const list = listPriceFromSellerPrice(seller, pricing.markupBps);
  const commission = Math.floor((seller * ambassadors.commissionBps) / 10_000);
  const margin = list - seller;
  const resaleMargin = Math.floor((list * 2000) / 10_000); // a 20% resale markup

  const field =
    "border-mist bg-paper focus:border-ink text-body-sm w-28 rounded-card border px-3 py-2 outline-none tabular-nums";

  return (
    <div className="flex flex-col gap-8">
      <header>
        <p className="text-label text-stone uppercase tracking-[2px]">Settings</p>
        <h1 className="font-serif text-h1 mt-1">Economics</h1>
        <p className="text-body-sm text-stone mt-2 max-w-prose">
          Sellers set their own price and are paid exactly that. Buyers see that price plus haat's
          margin. Ambassador commissions come out of haat's margin — never out of the seller's price
          — and haat keeps the rest to fund payments, marketing and buyer protection.
        </p>
      </header>

      <Card>
        <h2 className="font-serif text-h3 mb-1">One sale, today's settings</h2>
        <p className="text-body-sm text-stone mb-4">
          A seller price of {inr(seller)}, before payment fees.
        </p>
        <div className="overflow-x-auto">
          <table className="text-body-sm w-full min-w-[520px]">
            <thead className="text-label text-stone border-mist border-b uppercase tracking-[1px]">
              <tr>
                <th className="p-2 text-start font-normal" />
                <th className="p-2 text-end font-normal">Direct sale</th>
                <th className="p-2 text-end font-normal">Via ambassador link</th>
                <th className="p-2 text-end font-normal">Via resale page (+20%)</th>
              </tr>
            </thead>
            <tbody className="divide-mist divide-y tabular-nums">
              <tr>
                <td className="p-2">Buyer pays for the goods</td>
                <td className="p-2 text-end">{inr(list)}</td>
                <td className="p-2 text-end">{inr(list)}</td>
                <td className="p-2 text-end">{inr(list + resaleMargin)}</td>
              </tr>
              <tr>
                <td className="p-2">Seller receives</td>
                <td className="p-2 text-end">{inr(seller)}</td>
                <td className="p-2 text-end">{inr(seller)}</td>
                <td className="p-2 text-end">{inr(seller)}</td>
              </tr>
              <tr>
                <td className="p-2">Ambassador earns</td>
                <td className="text-stone p-2 text-end">—</td>
                <td className="p-2 text-end">{inr(commission)}</td>
                <td className="p-2 text-end">{inr(commission + resaleMargin)}</td>
              </tr>
              <tr className="font-medium">
                <td className="p-2">haat keeps</td>
                <td className="p-2 text-end">{inr(margin)}</td>
                <td className="p-2 text-end">{inr(margin - commission)}</td>
                <td className="p-2 text-end">{inr(margin - commission)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-caption text-stone mt-3 max-w-prose">
          Shipping, duties and destination taxes are charged to the buyer at cost on top and, while
          sellers book their own couriers, passed through to the seller. Payment fees (PayPal
          international ≈ 4.4% + a fixed fee; Razorpay ≈ 2–3%) and any discount codes come out of
          what haat keeps.
        </p>
      </Card>

      <ActionForm
        action={saveEconomicsSettings}
        confirm="Save these settings? A margin change reprices every listing immediately."
        className="flex flex-col gap-6"
      >
        <Card>
          <h2 className="font-serif text-h3 mb-3">Marketplace margin</h2>
          <label className="text-body-sm flex flex-wrap items-center gap-3">
            <span className="w-64">Added on top of the seller's price</span>
            <input
              name="markupPercent"
              defaultValue={pricing.markupBps / 100}
              className={field}
              inputMode="decimal"
            />
            <span className="text-stone">% — now {bpsLabel(pricing.markupBps)}</span>
          </label>
          <p className="text-caption text-stone mt-2">
            List prices round up to the whole rupee. Saving a new value reprices every listing.
          </p>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-3">Ambassador programme</h2>
          <div className="flex flex-col gap-3 text-body-sm">
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                name="ambEnabled"
                defaultChecked={ambassadors.enabled}
                className="accent-ink h-4 w-4"
              />
              Programme on (off: links still work, nothing new is earned, resale pages show the
              normal price)
            </label>
            <label className="flex flex-wrap items-center gap-3">
              <span className="w-64">Commission on the seller's price</span>
              <input
                name="ambCommissionPercent"
                defaultValue={ambassadors.commissionBps / 100}
                className={field}
                inputMode="decimal"
              />
              <span className="text-stone">% (at most the margin)</span>
            </label>
            <label className="flex flex-wrap items-center gap-3">
              <span className="w-64">Attribution window</span>
              <input
                name="ambCookieDays"
                defaultValue={ambassadors.cookieDays}
                className={field}
                inputMode="numeric"
              />
              <span className="text-stone">days after a click (1–90)</span>
            </label>
            <label className="flex flex-wrap items-center gap-3">
              <span className="w-64">Minimum payout</span>
              <input
                name="ambMinPayoutRupees"
                defaultValue={ambassadors.minPayoutInrMinor / 100}
                className={field}
                inputMode="numeric"
              />
              <span className="text-stone">₹</span>
            </label>
            <label className="flex flex-wrap items-center gap-3">
              <span className="w-64">Highest resale price over haat's</span>
              <input
                name="ambResaleMaxPercent"
                defaultValue={ambassadors.resaleMaxMarginBps / 100}
                className={field}
                inputMode="decimal"
              />
              <span className="text-stone">% above haat's price</span>
            </label>
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                name="ambAutoApprove"
                defaultChecked={ambassadors.autoApprove}
                className="accent-ink h-4 w-4"
              />
              Approve applications automatically (off: each one waits for review)
            </label>
          </div>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-3">Seller payouts</h2>
          <div className="flex flex-col gap-3 text-body-sm">
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                name="passThroughLogistics"
                defaultChecked={payouts.passThroughLogistics}
                className="accent-ink h-4 w-4"
              />
              Pay shipping, duties and taxes collected for a parcel to its seller (they book the
              courier). Applies to orders placed from now on.
            </label>
            <label className="flex flex-wrap items-center gap-3">
              <span className="w-64">Smallest automated payout</span>
              <input
                name="sellerMinPayoutRupees"
                defaultValue={payouts.minPayoutInrMinor / 100}
                className={field}
                inputMode="numeric"
              />
              <span className="text-stone">₹ (admins can always pay any amount)</span>
            </label>
          </div>
        </Card>

        <div>
          <SubmitButton size="md" pendingLabel="Saving…">
            Save economics
          </SubmitButton>
        </div>
      </ActionForm>

      <ActionForm action={saveAdsSettings} className="flex flex-col gap-4">
        <Card id="ads" className="scroll-mt-24">
          <h2 className="font-serif text-h3 mb-1">haat Ads</h2>
          <p className="text-caption text-stone mb-4">
            Campaigns our team runs for sellers (/seller/ads). Each request locks the terms in force
            when it was made.
          </p>
          <div className="flex flex-col gap-3 text-body-sm">
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                name="adsEnabled"
                defaultChecked={ads.enabled}
                className="accent-ink h-4 w-4"
              />
              Taking new requests (off: sellers see "paused"; running campaigns carry on)
            </label>
            <label className="flex flex-wrap items-center gap-3">
              <span className="w-64">Team fee on ad spend</span>
              <input
                name="adsFeePercent"
                defaultValue={ads.managementFeeBps / 100}
                className={field}
                inputMode="decimal"
              />
              <span className="text-stone">% (0 = no fee)</span>
            </label>
            <label className="flex flex-wrap items-center gap-3">
              <span className="w-64">haat co-invests on top</span>
              <input
                name="adsCoInvestPercent"
                defaultValue={ads.coInvestBps / 100}
                className={field}
                inputMode="decimal"
              />
              <span className="text-stone">% of the seller's budget, from haat's pocket</span>
            </label>
            <label className="flex flex-wrap items-center gap-3">
              <span className="w-64">Smallest monthly budget</span>
              <input
                name="adsMinBudgetRupees"
                defaultValue={ads.minMonthlyBudgetInrMinor / 100}
                className={field}
                inputMode="numeric"
              />
              <span className="text-stone">₹</span>
            </label>
          </div>
        </Card>
        <div>
          <SubmitButton size="md" pendingLabel="Saving…">
            Save haat Ads terms
          </SubmitButton>
        </div>
      </ActionForm>

      <p className="text-body-sm text-stone">
        Shipping prices live on their own page:{" "}
        <Link href="/admin/settings/shipping" className="text-ink underline underline-offset-4">
          Shipping rates →
        </Link>
      </p>
    </div>
  );
}
