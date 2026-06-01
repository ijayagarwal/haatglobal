import { ArrowSquareOut } from "@phosphor-icons/react/dist/ssr";
import { redirect } from "next/navigation";
import { requireSeller } from "@/lib/auth/session";
import { signOrderDocUrl } from "@/lib/docs/store";
import { formatCurrency } from "@/lib/i18n/format";
import { loadSellerPayoutsView } from "@/lib/payouts/query";
import { payoutCycleLabel } from "@/lib/payouts/schedule";
import { getSellerByUserId } from "@/lib/seller/onboarding";
import { MonthlyStatementForm } from "./MonthlyStatementForm";

export const metadata = { title: "Payouts" };

/**
 * Seller payouts page — Design System v2 §10 S-05 / Plan P4.C024.
 *
 * Three blocks:
 *
 *   • Pending — released-but-unpaid escrow funds. The next daily
 *     payout batch (cron at /api/v1/cron/payouts-batch) converts these
 *     to INR via current FX + creates a payout per seller above the
 *     ₹100 floor. The breakdown shows the buyer-currency totals + the
 *     INR equivalent at today's FX so the seller can see WHY they're
 *     getting what they're getting.
 *
 *   • Processing — payouts that have left haat for RazorpayX but
 *     haven't settled to the seller's bank yet. UTR is null + status
 *     is processing.
 *
 *   • Paid — settled payouts with UTR + downloadable FIRC link.
 */
export default async function SellerPayoutsPage() {
  const profile = await requireSeller("/seller/payouts");
  const seller = await getSellerByUserId(profile.id);
  if (!seller) redirect("/seller/signup");

  const view = await loadSellerPayoutsView(seller.id);
  const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

  // Sign FIRC URLs server-side. Canonical paths are in the docs
  // bucket; 5-minute signed URLs (P4.C053 pattern) keep buyer PII +
  // bank details private. NULL fircUrl renders "FIRC pending".
  const fircSignedByPayout = new Map<string, string>();
  for (const p of view.paid) {
    if (!p.fircUrl) continue;
    const signed = await signOrderDocUrl(p.fircUrl);
    if (signed) fircSignedByPayout.set(p.id, signed);
  }

  return (
    <div className="flex flex-col gap-10">
      <header>
        <h1 className="font-serif text-h1 text-ink">Payouts</h1>
        <p className="text-body-sm text-stone mt-2 max-w-prose">
          You sell in USD/EUR/GBP/AED; we settle to your Indian bank account in INR. Payouts run
          daily — anything above the ₹100 floor goes out the next morning. Your tier sets the cycle:{" "}
          <span className="text-ink font-medium">{payoutCycleLabel(seller.tier)}</span> after the
          buyer confirms delivery.
        </p>
        {!seller.razorpayxFundAccountId && (
          <div className="border-amber bg-amber-l mt-4 rounded-card border p-4 text-body-sm">
            <p className="text-amber font-medium">Bank account not yet linked for payouts.</p>
            <p className="text-ink/80 mt-1">
              Visit your seller settings to verify your bank account. Until then, released funds
              stay pending.
            </p>
          </div>
        )}
      </header>

      {/* Pending */}
      <section>
        <h2 className="font-serif text-h3 text-ink mb-3">Pending</h2>
        {view.pending.holdCount === 0 ? (
          <p className="text-body-sm text-stone">
            Nothing pending right now. When a buyer order completes and the 7-day buyer window
            lapses, the amount lands here for the next payout batch.
          </p>
        ) : (
          <div className="border-mist bg-paper rounded-card border p-5">
            <p className="text-body text-stone">Next payout will be approximately</p>
            <p className="font-serif text-h2 text-ink mt-1 tabular-nums">
              {inr(view.pending.totalInrPaise)}
            </p>
            <p className="text-caption text-stone mt-1">
              From {view.pending.holdCount} {view.pending.holdCount === 1 ? "order" : "orders"} ·
              breakdown below
            </p>
            <ul className="border-mist text-body-sm mt-4 flex flex-col gap-2 border-t pt-4">
              {view.pending.breakdown.map((b) => (
                <li key={b.currency} className="flex items-baseline justify-between">
                  <span className="text-stone">
                    {formatCurrency(b.amountMinor, b.currency, { fromMinor: true })} in {b.currency}
                  </span>
                  <span className="text-ink tabular-nums">→ {inr(b.inrPaise)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Processing */}
      {view.processing.length > 0 && (
        <section>
          <h2 className="font-serif text-h3 text-ink mb-3">On the way</h2>
          <ul className="flex flex-col gap-3">
            {view.processing.map((p) => (
              <li
                key={p.id}
                className="border-mist bg-paper rounded-card flex items-baseline justify-between border p-4"
              >
                <div>
                  <p className="text-body text-ink tabular-nums">{inr(p.amountInrPaise)}</p>
                  <p className="text-caption text-stone mt-0.5">
                    Submitted{" "}
                    {p.submittedAt
                      ? p.submittedAt.toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                        })
                      : "queued"}
                    {p.providerPayoutId ? ` · ref ${p.providerPayoutId}` : ""}
                  </p>
                </div>
                <span className="text-amber bg-amber-l rounded-pill px-2 py-0.5 text-caption font-medium">
                  Processing
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Paid */}
      <section>
        <h2 className="font-serif text-h3 text-ink mb-3">Settled</h2>
        {view.paid.length === 0 ? (
          <p className="text-body-sm text-stone">
            Your first paid payout shows up here with the bank UTR + a downloadable FIRC PDF.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {view.paid.map((p) => (
              <li
                key={p.id}
                className="border-mist bg-paper rounded-card flex flex-col gap-2 border p-4 md:flex-row md:items-baseline md:justify-between"
              >
                <div>
                  <p className="font-serif text-h4 text-ink tabular-nums">
                    {inr(p.amountInrPaise)}
                  </p>
                  <p className="text-caption text-stone mt-0.5 font-mono">
                    UTR {p.utr ?? "—"} ·{" "}
                    {p.settledAt
                      ? p.settledAt.toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })
                      : "—"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {fircSignedByPayout.has(p.id) ? (
                    <a
                      href={fircSignedByPayout.get(p.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-stone hover:text-ink text-caption inline-flex items-center gap-1 underline-offset-4 hover:underline"
                    >
                      FIRC PDF <ArrowSquareOut size={12} weight="bold" aria-hidden />
                    </a>
                  ) : (
                    <span className="text-caption text-stone">FIRC pending</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Monthly statement download (P4.C073) */}
      <section className="border-mist bg-paper rounded-card border p-5">
        <h2 className="font-serif text-h3 text-ink mb-2">Monthly statement</h2>
        <p className="text-body-sm text-stone mb-3 max-w-prose">
          Pick a month and we'll generate a PDF reconciling every order, the haat fee, refunds, and
          the net that landed in your bank. Useful for your accountant + GST filings.
        </p>
        <MonthlyStatementForm />
      </section>
    </div>
  );
}
