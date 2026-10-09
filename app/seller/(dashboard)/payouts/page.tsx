import { ArrowSquareOut } from "@phosphor-icons/react/dist/ssr";
import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { bankAccounts, payouts } from "@/lib/db/schema";
import { signOrderDocUrl } from "@/lib/docs/store";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { loadLedgerHolds, totalsByStage } from "@/lib/payouts/ledger";
import { payoutCycleLabel, payoutWindowDays } from "@/lib/payouts/schedule";
import { getSellerByUserId } from "@/lib/seller/onboarding";
import { MonthlyStatementForm } from "./MonthlyStatementForm";

export const metadata = { title: "Payouts" };

const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

/**
 * Seller payouts — where every rupee of the seller's money is, right now.
 *
 * Reads the same payout ledger the admin console pays from
 * (lib/payouts/ledger.ts), so the figure a seller sees here is the figure
 * they receive. Four stages, in the order money moves:
 *   awaiting delivery → in the buyer's window → ready → paid.
 */
export default async function SellerPayoutsPage() {
  const profile = await requireSeller("/seller/payouts");
  const seller = await getSellerByUserId(profile.id);
  if (!seller) redirect("/seller/signup");

  const [holds, history, bank] = await Promise.all([
    loadLedgerHolds({ sellerId: seller.id, unpaidOnly: true }),
    db
      .select({
        id: payouts.id,
        amountInrMinor: payouts.amountInrMinor,
        status: payouts.status,
        provider: payouts.paymentProvider,
        utr: payouts.utr,
        fircUrl: payouts.fircUrl,
        holdIds: payouts.holdIds,
        scheduledAt: payouts.scheduledAt,
        settledAt: payouts.settledAt,
      })
      .from(payouts)
      .where(eq(payouts.sellerId, seller.id))
      .orderBy(desc(payouts.scheduledAt))
      .limit(50),
    seller.bankAccountId
      ? db
          .select({
            bankName: bankAccounts.bankName,
            last4: bankAccounts.accountNumberLast4,
            holder: bankAccounts.accountHolderName,
            verified: bankAccounts.verified,
          })
          .from(bankAccounts)
          .where(eq(bankAccounts.id, seller.bankAccountId))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
  ]);

  const totals = totalsByStage(holds);
  const paidToDate = history
    .filter((p) => p.status === "paid")
    .reduce((s, p) => s + p.amountInrMinor, 0);
  const upcoming = holds
    .filter((h) => h.stage === "in_window" || h.stage === "in_transit" || h.stage === "ready")
    .sort((a, b) => {
      const order = { ready: 0, in_window: 1, in_transit: 2 } as Record<string, number>;
      return (
        (order[a.stage] ?? 3) - (order[b.stage] ?? 3) ||
        (a.releaseAt?.getTime() ?? a.placedAt.getTime()) -
          (b.releaseAt?.getTime() ?? b.placedAt.getTime())
      );
    });
  const anyLegacy = holds.some((h) => h.payout.model === "legacy");

  // FIRC links are signed per request (5-minute URLs keep bank details private).
  const fircByPayout = new Map<string, string>();
  for (const p of history) {
    if (p.status !== "paid" || !p.fircUrl) continue;
    const signed = await signOrderDocUrl(p.fircUrl);
    if (signed) fircByPayout.set(p.id, signed);
  }

  return (
    <div className="flex flex-col gap-10">
      <header>
        <h1 className="font-serif text-h1 text-ink">Payouts</h1>
        <p className="text-body-sm text-stone mt-2 max-w-prose">
          You're paid your own price for every piece you sell — nothing is deducted from it — plus
          the shipping and duties the buyer paid for your parcel, since you book the courier. Money
          becomes ready{" "}
          <span className="text-ink font-medium">{payoutCycleLabel(seller.tier)}</span> after
          delivery (the buyer's window for your tier), then goes to your bank in INR.
        </p>
      </header>

      {/* Bank account */}
      <section
        className={`rounded-card border p-4 text-body-sm ${
          bank?.verified ? "border-mist bg-paper" : "border-amber bg-amber-l"
        }`}
      >
        {bank ? (
          <p className="text-ink">
            Paying to <span className="font-medium">{bank.holder}</span> · {bank.bankName ?? "Bank"}{" "}
            ••{bank.last4}
            {bank.verified ? (
              <span className="text-sage ms-2">verified</span>
            ) : (
              <span className="text-amber ms-2">verification pending — payouts wait for it</span>
            )}
            <span className="text-stone ms-2">
              · Need to change it?{" "}
              <Link href="/account/support" className="underline underline-offset-4">
                Contact support
              </Link>
            </span>
          </p>
        ) : (
          <p className="text-ink">
            <span className="text-amber font-medium">No bank account yet.</span> Add one so we can
            pay you —{" "}
            <Link href="/seller/signup/bank" className="underline underline-offset-4">
              add your bank account
            </Link>
            .
          </p>
        )}
      </section>

      {/* Stages */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stage
          label="Ready to pay"
          value={inr(totals.ready.inrMinor)}
          note="Goes out in the next payout"
          emphasis={totals.ready.inrMinor > 0}
        />
        <Stage
          label="In buyer's window"
          value={inr(totals.in_window.inrMinor)}
          note={`${totals.in_window.count} order${totals.in_window.count === 1 ? "" : "s"} · releases ${payoutWindowDays(seller.tier)} days after delivery`}
        />
        <Stage
          label="Awaiting delivery"
          value={inr(totals.in_transit.inrMinor)}
          note="Mark orders delivered to start the clock"
        />
        <Stage
          label="Paid to date"
          value={inr(paidToDate)}
          note={`${history.filter((p) => p.status === "paid").length} payouts`}
        />
      </section>

      {totals.frozen.count > 0 && (
        <p className="border-brick bg-brick-l rounded-card border p-4 text-body-sm text-ink">
          {inr(totals.frozen.inrMinor)} is on hold while we look into{" "}
          {totals.frozen.count === 1 ? "an order" : `${totals.frozen.count} orders`}. We'll be in
          touch — nothing is lost.
        </p>
      )}

      {/* Order by order */}
      <section>
        <h2 className="font-serif text-h3 text-ink mb-3">Order by order</h2>
        {upcoming.length === 0 ? (
          <p className="text-body-sm text-stone">
            Nothing on the way yet. Each order you sell appears here with the date its money becomes
            yours.
          </p>
        ) : (
          <div className="border-mist bg-paper rounded-card overflow-x-auto border">
            <table className="text-body-sm w-full">
              <thead className="text-label text-stone border-mist border-b uppercase tracking-[1px]">
                <tr>
                  <th className="p-3 text-start font-normal">Order</th>
                  <th className="p-3 text-start font-normal">Where it is</th>
                  <th className="p-3 text-end font-normal">Your price</th>
                  <th className="p-3 text-end font-normal">Shipping &amp; duties</th>
                  <th className="p-3 text-end font-normal">You receive</th>
                </tr>
              </thead>
              <tbody className="divide-mist divide-y">
                {upcoming.map((h) => {
                  const logistics =
                    (h.shippingInrMinor ?? 0) + (h.dutyInrMinor ?? 0) + (h.taxInrMinor ?? 0);
                  return (
                    <tr key={h.id}>
                      <td className="p-3">
                        <Link
                          href={`/seller/orders/${h.orderNumber}`}
                          className="font-mono underline-offset-4 hover:underline"
                        >
                          {h.orderNumber}
                        </Link>
                        <span className="text-caption text-stone block">
                          placed {formatDate(h.placedAt)}
                        </span>
                      </td>
                      <td className="p-3">
                        {h.stage === "ready" && <span className="text-sage">Ready to pay</span>}
                        {h.stage === "in_window" && h.releaseAt && (
                          <span>Ready on {formatDate(h.releaseAt)}</span>
                        )}
                        {h.stage === "in_transit" && (
                          <span className="text-stone">Awaiting delivery</span>
                        )}
                      </td>
                      <td className="p-3 text-end font-mono tabular-nums">
                        {h.goodsSellerInrMinor !== null ? inr(h.goodsSellerInrMinor) : "—"}
                      </td>
                      <td className="text-stone p-3 text-end font-mono tabular-nums">
                        {h.payout.model === "seller_price" ? inr(logistics) : "—"}
                      </td>
                      <td className="p-3 text-end font-mono tabular-nums">
                        {inr(h.payout.payoutInrMinor)}
                        {h.payout.model === "legacy" && (
                          <span className="text-caption text-stone block">
                            after {inr(h.payout.commissionInrMinor)} fee
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {anyLegacy && (
          <p className="text-caption text-stone mt-2 max-w-prose">
            Orders placed before haat moved to "your price, nothing deducted" settle under the terms
            they were sold on — the 8% fee shown on those lines. Every newer order pays your full
            price.
          </p>
        )}
      </section>

      {/* History */}
      <section>
        <h2 className="font-serif text-h3 text-ink mb-3">Payout history</h2>
        {history.length === 0 ? (
          <p className="text-body-sm text-stone">
            Your first payout shows up here with the bank reference (UTR) and a downloadable FIRC.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {history.map((p) => (
              <li
                key={p.id}
                className="border-mist bg-paper rounded-card flex flex-col gap-2 border p-4 md:flex-row md:items-center md:justify-between"
              >
                <div>
                  <p className="font-serif text-h4 text-ink tabular-nums">
                    {inr(p.amountInrMinor)}
                  </p>
                  <p className="text-caption text-stone mt-0.5">
                    {p.holdIds.length} order{p.holdIds.length === 1 ? "" : "s"} ·{" "}
                    {formatDate(p.settledAt ?? p.scheduledAt)}
                    {p.utr && <span className="font-mono"> · UTR {p.utr}</span>}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <PayoutBadge status={p.status} />
                  {fircByPayout.has(p.id) && (
                    <a
                      href={fircByPayout.get(p.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-stone hover:text-ink text-caption inline-flex items-center gap-1 underline-offset-4 hover:underline"
                    >
                      FIRC PDF <ArrowSquareOut size={12} weight="bold" aria-hidden />
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="border-mist bg-paper rounded-card border p-5">
        <h2 className="font-serif text-h3 text-ink mb-2">Monthly statement</h2>
        <p className="text-body-sm text-stone mb-3 max-w-prose">
          Pick a month and we'll generate a PDF reconciling every order and the amount that landed
          in your bank. Useful for your accountant and GST filings.
        </p>
        <MonthlyStatementForm />
      </section>
    </div>
  );
}

function Stage({
  label,
  value,
  note,
  emphasis,
}: {
  label: string;
  value: string;
  note: string;
  emphasis?: boolean;
}) {
  return (
    <div className="border-mist bg-paper rounded-card border p-4">
      <p className="text-label text-stone uppercase tracking-[1.5px]">{label}</p>
      <p className={`font-serif text-h2 mt-1 tabular-nums ${emphasis ? "text-sage" : "text-ink"}`}>
        {value}
      </p>
      <p className="text-caption text-stone mt-1">{note}</p>
    </div>
  );
}

function PayoutBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    paid: { label: "Paid", cls: "bg-sage/15 text-sage" },
    processing: { label: "On the way", cls: "bg-amber/15 text-amber" },
    scheduled: { label: "Scheduled", cls: "bg-amber/15 text-amber" },
    failed: { label: "Failed — we'll retry", cls: "bg-brick/10 text-brick" },
    reversed: { label: "Bounced — we'll retry", cls: "bg-brick/10 text-brick" },
  };
  const m = map[status] ?? { label: status, cls: "bg-mist/40 text-stone" };
  return <span className={`text-caption rounded-full px-2 py-0.5 ${m.cls}`}>{m.label}</span>;
}
