import { EarningStatus, earningKindLabel } from "@/components/ambassadors/EarningStatus";
import { loadEarnings, loadEarningTotals } from "@/lib/ambassadors/dashboard";
import { requireAmbassador } from "@/lib/ambassadors/session";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { bpsLabel } from "@/lib/settings/schema";

export const metadata = { title: "Earnings — Ambassador studio" };

const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

/**
 * /ambassador/earnings — every earning, line by line, with where it stands.
 * Order numbers are shown so an ambassador can match a sale to a buyer they
 * know; buyer identities never are.
 */
export default async function AmbassadorEarningsPage() {
  const { ambassador } = await requireAmbassador("/ambassador/earnings");
  const [rows, totals] = await Promise.all([
    loadEarnings(ambassador.id, 300),
    loadEarningTotals(ambassador.id),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h2 className="font-serif text-h2 text-ink">Earnings</h2>
        <p className="text-body-sm text-stone mt-1 max-w-prose">
          An earning is <span className="text-amber">on its way</span> while the order travels,{" "}
          <span className="text-sage">confirmed</span> once it's delivered and the buyer's return
          window has closed, and paid in the next monthly payout. If an order is cancelled or
          refunded before then, its earning is reversed.
        </p>
      </header>

      <dl className="text-body-sm flex flex-wrap gap-x-8 gap-y-2">
        <div>
          <dt className="text-stone">On its way</dt>
          <dd className="text-ink font-mono">{inr(totals.pendingInrMinor)}</dd>
        </div>
        <div>
          <dt className="text-stone">Confirmed, unpaid</dt>
          <dd className="text-sage font-mono">{inr(totals.availableInrMinor)}</dd>
        </div>
        <div>
          <dt className="text-stone">Paid</dt>
          <dd className="text-ink font-mono">{inr(totals.paidInrMinor)}</dd>
        </div>
        <div>
          <dt className="text-stone">Reversed</dt>
          <dd className="text-stone font-mono">{inr(totals.reversedInrMinor)}</dd>
        </div>
      </dl>

      {rows.length === 0 ? (
        <p className="border-mist bg-paper rounded-card text-body-sm text-stone border p-5">
          No earnings yet — they'll appear here the moment an order comes through your link.
        </p>
      ) : (
        <div className="border-mist bg-paper rounded-card overflow-x-auto border">
          <table className="text-body-sm w-full">
            <thead className="text-label text-stone border-mist border-b uppercase tracking-[1px]">
              <tr>
                <th className="p-3 text-start font-normal">Date</th>
                <th className="p-3 text-start font-normal">Order</th>
                <th className="p-3 text-start font-normal">What</th>
                <th className="p-3 text-end font-normal">Amount</th>
                <th className="p-3 text-start font-normal">Status</th>
              </tr>
            </thead>
            <tbody className="divide-mist divide-y">
              {rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="text-stone p-3 whitespace-nowrap">{formatDate(r.createdAt)}</td>
                  <td className="p-3 font-mono">{r.orderNumber ?? "—"}</td>
                  <td className="p-3">
                    <span className="text-ink">{earningKindLabel(r.kind)}</span>
                    {r.rateBps !== null && (
                      <span className="text-stone"> · {bpsLabel(r.rateBps)}</span>
                    )}
                    {r.itemTitle && (
                      <span className="text-caption text-stone block line-clamp-1">
                        {r.qty && r.qty > 1 ? `${r.qty} × ` : ""}
                        {r.itemTitle}
                      </span>
                    )}
                    {r.note && <span className="text-caption text-stone block">{r.note}</span>}
                    {r.status === "reversed" && r.reverseReason && (
                      <span className="text-caption text-brick block">{r.reverseReason}</span>
                    )}
                  </td>
                  <td className="p-3 text-end font-mono tabular-nums">{inr(r.amountInrMinor)}</td>
                  <td className="p-3">
                    <EarningStatus status={r.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
