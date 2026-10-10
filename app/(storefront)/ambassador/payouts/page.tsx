import { PayoutDetailsForm } from "@/components/ambassadors/PayoutDetailsForm";
import { loadEarningTotals, loadPayoutHistory } from "@/lib/ambassadors/dashboard";
import { requireAmbassador } from "@/lib/ambassadors/session";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Payouts — Ambassador studio" };

const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

/**
 * /ambassador/payouts — where to send the money, and what's been sent.
 * Payouts go out monthly once confirmed earnings pass the minimum.
 */
export default async function AmbassadorPayoutsPage() {
  const { ambassador } = await requireAmbassador("/ambassador/payouts");
  const [settings, totals, history] = await Promise.all([
    getSettings("ambassadors"),
    loadEarningTotals(ambassador.id),
    loadPayoutHistory(ambassador.id),
  ]);

  return (
    <div className="flex flex-col gap-10">
      <header>
        <h2 className="font-serif text-h2 text-ink">Payouts</h2>
        <p className="text-body-sm text-stone mt-1 max-w-prose">
          Confirmed earnings above {inr(settings.minPayoutInrMinor)} are paid monthly — to your
          Indian bank or UPI in rupees, or to PayPal if you're outside India. You have{" "}
          <span className="text-sage font-medium">{inr(totals.availableInrMinor)}</span> confirmed
          and unpaid.
        </p>
      </header>

      <section className="border-mist bg-paper rounded-card border p-5 md:p-6">
        <h3 className="font-serif text-h3 text-ink mb-4">Where should we pay you?</h3>
        <PayoutDetailsForm
          defaultMethod={
            ambassador.countryCode && ambassador.countryCode !== "IN" ? "paypal" : "bank_in"
          }
          current={{
            method: ambassador.payoutMethod,
            accountName: ambassador.payoutAccountName,
            ifsc: ambassador.payoutIfsc,
            last4: ambassador.payoutAccountLast4,
            upiId: ambassador.payoutUpiId,
            paypalEmail: ambassador.payoutPaypalEmail,
            hasPan: Boolean(ambassador.payoutPanEncrypted),
          }}
        />
      </section>

      <section>
        <h3 className="font-serif text-h3 text-ink mb-3">Payout history</h3>
        {history.length === 0 ? (
          <p className="border-mist bg-paper rounded-card text-body-sm text-stone border p-5">
            Your first payout appears here with its reference number.
          </p>
        ) : (
          <ul className="border-mist bg-paper divide-mist rounded-card divide-y border">
            {history.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
                <div>
                  <p className="font-serif text-h4 text-ink tabular-nums">
                    {inr(p.amountInrMinor - p.tdsInrMinor)}
                  </p>
                  <p className="text-caption text-stone">
                    {formatDate(p.paidAt)} ·{" "}
                    {p.method === "paypal" ? "PayPal" : p.method === "upi" ? "UPI" : "Bank"} · ref{" "}
                    <span className="font-mono">{p.reference}</span>
                  </p>
                </div>
                <p className="text-caption text-stone text-end">
                  {earnLine(p.amountInrMinor, p.tdsInrMinor)}
                  {p.paidCurrency && p.paidAmountMinor !== null && (
                    <span className="block">
                      sent as{" "}
                      {formatCurrency(p.paidAmountMinor, p.paidCurrency, { fromMinor: true })}
                    </span>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function earnLine(gross: number, tds: number): string {
  if (tds <= 0) return `${inr(gross)} earned`;
  return `${inr(gross)} earned − ${inr(tds)} TDS`;
}
