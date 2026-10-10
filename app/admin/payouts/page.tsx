import { desc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  freezeHold,
  recordManualPayout,
  releaseHoldNow,
  retryPayoutAction,
  runEscrowReleaseNow,
  runPayoutBatchNow,
  sendPayoutNow,
  unfreezeHold,
} from "@/lib/admin/payout-actions";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { bankAccounts, payouts, sellers, users } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { availablePayoutMethods } from "@/lib/payouts/batch";
import { type LedgerHold, loadLedgerHolds, totalsByStage } from "@/lib/payouts/ledger";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Payouts — Admin", robots: { index: false, follow: false } };

const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

/**
 * /admin/payouts — where seller money is tracked and paid.
 *
 * Every rupee owed to a seller is in exactly one stage:
 *   in transit → in the buyer's window → ready to pay → paid (or frozen).
 * "Ready" balances are paid here: by recording a bank transfer you made
 * (with its UTR), or — when RazorpayX is configured — sent directly. Each
 * payout is fixed in INR at order time (the seller's own price + logistics),
 * so what this page shows is exactly what the seller sees and receives.
 */
export default async function AdminPayoutsPage() {
  await requireAdmin("/admin/payouts");

  const [holds, recent, payoutSettings] = await Promise.all([
    loadLedgerHolds({ unpaidOnly: true }),
    db
      .select({
        id: payouts.id,
        sellerId: payouts.sellerId,
        amountInrMinor: payouts.amountInrMinor,
        status: payouts.status,
        provider: payouts.paymentProvider,
        utr: payouts.utr,
        failureReason: payouts.failureReason,
        scheduledAt: payouts.scheduledAt,
        settledAt: payouts.settledAt,
        holdIds: payouts.holdIds,
        sellerName: sellers.businessName,
      })
      .from(payouts)
      .leftJoin(sellers, eq(sellers.id, payouts.sellerId))
      .orderBy(desc(payouts.scheduledAt))
      .limit(40),
    getSettings("payouts"),
  ]);
  const methods = availablePayoutMethods();
  const totals = totalsByStage(holds);

  // Ready balances per seller, with the bank details needed to pay them.
  const ready = holds.filter((h) => h.stage === "ready");
  const readyBySeller = new Map<string, LedgerHold[]>();
  for (const h of ready) {
    const list = readyBySeller.get(h.sellerId) ?? [];
    list.push(h);
    readyBySeller.set(h.sellerId, list);
  }
  const sellerIds = Array.from(new Set(holds.map((h) => h.sellerId)));
  const sellerRows =
    sellerIds.length === 0
      ? []
      : await db
          .select({
            id: sellers.id,
            businessName: sellers.businessName,
            ownerName: users.name,
            ownerEmail: users.email,
            ownerPhone: users.phone,
            fundAccountId: sellers.razorpayxFundAccountId,
            bankHolder: bankAccounts.accountHolderName,
            bankName: bankAccounts.bankName,
            ifsc: bankAccounts.ifsc,
            last4: bankAccounts.accountNumberLast4,
            bankVerified: bankAccounts.verified,
          })
          .from(sellers)
          .leftJoin(users, eq(users.id, sellers.userId))
          .leftJoin(bankAccounts, eq(bankAccounts.id, sellers.bankAccountId))
          .where(inArray(sellers.id, sellerIds));
  const sellerById = new Map(sellerRows.map((s) => [s.id, s]));

  const readyRows = Array.from(readyBySeller.entries())
    .map(([sellerId, list]) => ({
      sellerId,
      seller: sellerById.get(sellerId),
      holds: list,
      amount: list.reduce((s, h) => s + h.payout.payoutInrMinor, 0),
      oldestReleased: list.reduce<Date | null>(
        (min, h) => (h.releasedAt && (!min || h.releasedAt < min) ? h.releasedAt : min),
        null,
      ),
    }))
    .sort((a, b) => (a.oldestReleased?.getTime() ?? 0) - (b.oldestReleased?.getTime() ?? 0));

  const upcoming = holds
    .filter((h) => h.stage === "in_window")
    .sort((a, b) => (a.releaseAt?.getTime() ?? 0) - (b.releaseAt?.getTime() ?? 0));
  const inTransit = holds
    .filter((h) => h.stage === "in_transit")
    .sort((a, b) => a.placedAt.getTime() - b.placedAt.getTime());
  const frozen = holds.filter((h) => h.stage === "frozen");

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-label text-stone uppercase tracking-[2px]">Commerce</p>
          <h1 className="font-serif text-h1 mt-1">Payouts</h1>
          <p className="text-body-sm text-stone mt-2 max-w-prose">
            Sellers are paid their own price for every piece, plus the shipping and duties collected
            for their parcel. Money becomes ready once the buyer's window after delivery closes. Pay
            it by recording the bank transfer you made
            {methods.includes("razorpayx") ? ", or send it through RazorpayX" : ""}.
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <ActionForm action={runEscrowReleaseNow} showInline={false}>
            <SubmitButton variant="secondary" pendingLabel="Releasing…">
              Release due escrow
            </SubmitButton>
          </ActionForm>
          {methods.some((m) => m !== "manual") && (
            <ActionForm
              action={runPayoutBatchNow}
              showInline={false}
              confirm="Send every ready balance above the floor now?"
            >
              <SubmitButton variant="secondary" pendingLabel="Sending…">
                Run automated payouts
              </SubmitButton>
            </ActionForm>
          )}
          {readyRows.length > 0 && (
            <a
              href="/admin/payouts/export"
              className="border-ink text-ink hover:bg-bone-d inline-flex h-9 items-center rounded-card border px-3 text-[13px]"
            >
              Export bank file (CSV)
            </a>
          )}
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StageTile
          label="Ready to pay"
          amount={totals.ready.inrMinor}
          note={`${readyRows.length} seller${readyRows.length === 1 ? "" : "s"}`}
          tone={totals.ready.inrMinor > 0 ? "amber" : undefined}
        />
        <StageTile
          label="In buyer window"
          amount={totals.in_window.inrMinor}
          note={
            upcoming[0]?.releaseAt
              ? `next releases ${formatDate(upcoming[0].releaseAt)}`
              : "nothing pending"
          }
        />
        <StageTile
          label="Awaiting delivery"
          amount={totals.in_transit.inrMinor}
          note={`${totals.in_transit.count} order bundle${totals.in_transit.count === 1 ? "" : "s"}`}
        />
        <StageTile
          label="Frozen"
          amount={totals.frozen.inrMinor}
          note={`${totals.frozen.count} on hold`}
          tone={totals.frozen.count > 0 ? "brick" : undefined}
        />
      </section>

      {/* Ready to pay */}
      <section>
        <h2 className="font-serif text-h3 mb-1">Ready to pay</h2>
        <p className="text-body-sm text-stone mb-4">
          Oldest first. Balances under {inr(payoutSettings.minPayoutInrMinor)} are skipped by the
          automated run but can always be paid here.
        </p>
        {readyRows.length === 0 ? (
          <Card>
            <EmptyState
              title="Nobody is waiting to be paid."
              description="When a buyer's window closes after delivery, the seller's money lands here."
            />
          </Card>
        ) : (
          <ul className="flex flex-col gap-3">
            {readyRows.map((r) => {
              const s = r.seller;
              const bankOk = Boolean(s?.ifsc && s?.last4);
              return (
                <li key={r.sellerId}>
                  <Card>
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0">
                        <Link
                          href={`/admin/sellers/${r.sellerId}`}
                          className="font-serif text-h4 text-ink underline-offset-4 hover:underline"
                        >
                          {s?.businessName ?? s?.ownerName ?? "Unnamed seller"}
                        </Link>
                        <p className="text-caption text-stone mt-1 font-mono">
                          {s?.ownerEmail ?? "—"}
                          {s?.ownerPhone ? ` · ${s.ownerPhone}` : ""}
                        </p>
                        <p className="text-body-sm text-ink mt-2">
                          {bankOk ? (
                            <>
                              {s?.bankHolder} · {s?.bankName ?? "Bank"} · {s?.ifsc} · ••{s?.last4}
                              {!s?.bankVerified && (
                                <span className="text-amber ms-2">unverified</span>
                              )}
                            </>
                          ) : (
                            <span className="text-brick">
                              No bank account on file — ask the seller to add one.
                            </span>
                          )}
                        </p>
                        <p className="text-caption text-stone mt-1">
                          {r.holds.length} order{r.holds.length === 1 ? "" : "s"}:{" "}
                          {r.holds.map((h) => h.orderNumber).join(", ")}
                        </p>
                      </div>
                      <div className="text-end">
                        <p className="font-serif text-h2 tabular-nums">{inr(r.amount)}</p>
                        {r.oldestReleased && (
                          <p className="text-caption text-stone">
                            ready since {formatDate(r.oldestReleased)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="border-mist mt-4 grid gap-4 border-t pt-4 md:grid-cols-2">
                      <ActionForm
                        action={recordManualPayout}
                        confirm={`Record ${inr(r.amount)} as paid to this seller? Only do this after the transfer has gone out.`}
                      >
                        <input type="hidden" name="sellerId" value={r.sellerId} />
                        <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
                          Record a bank transfer
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <input
                            name="utr"
                            required
                            placeholder="UTR / bank reference"
                            className="border-mist bg-paper focus:border-ink text-body-sm min-w-0 flex-1 rounded-card border px-3 py-2 font-mono outline-none"
                          />
                          <input
                            type="date"
                            name="paidOn"
                            defaultValue={today}
                            max={today}
                            aria-label="Transfer date"
                            className="border-mist bg-paper focus:border-ink text-body-sm rounded-card border px-2 py-2 outline-none"
                          />
                        </div>
                        <input
                          name="notes"
                          placeholder="Note (optional)"
                          className="border-mist bg-paper focus:border-ink text-body-sm mt-2 w-full rounded-card border px-3 py-2 outline-none"
                        />
                        <div className="mt-2">
                          <SubmitButton pendingLabel="Recording…">
                            Mark {inr(r.amount)} paid
                          </SubmitButton>
                        </div>
                      </ActionForm>

                      {methods.some((m) => m !== "manual") && (
                        <ActionForm
                          action={sendPayoutNow}
                          confirm={`Send ${inr(r.amount)} to this seller's bank now?`}
                        >
                          <input type="hidden" name="sellerId" value={r.sellerId} />
                          <input
                            type="hidden"
                            name="method"
                            value={methods.includes("razorpayx") ? "razorpayx" : "mock"}
                          />
                          <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
                            Send automatically
                          </p>
                          <p className="text-body-sm text-stone mb-2">
                            {methods.includes("razorpayx")
                              ? "Through RazorpayX to the verified account above. The UTR is filled in when the bank confirms."
                              : "Dev mock — no money moves."}
                            {!s?.fundAccountId &&
                              " The payout account is registered on first send."}
                          </p>
                          <SubmitButton variant="secondary" pendingLabel="Sending…">
                            Send {inr(r.amount)}
                          </SubmitButton>
                        </ActionForm>
                      )}
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Upcoming */}
      <section>
        <h2 className="font-serif text-h3 mb-1">In the buyer's window</h2>
        <p className="text-body-sm text-stone mb-4">
          Delivered. Each releases automatically on its date unless you freeze it; release early
          when a buyer has confirmed they're happy.
        </p>
        <HoldTable holds={upcoming.slice(0, 60)} sellerById={sellerById} mode="window" />
      </section>

      {/* In transit */}
      <section>
        <h2 className="font-serif text-h3 mb-1">Awaiting delivery</h2>
        <p className="text-body-sm text-stone mb-4">
          Paid by the buyer, not yet marked delivered. The oldest ones at the top are worth a nudge
          to the seller — escrow can't release until delivery is recorded.
        </p>
        <HoldTable holds={inTransit.slice(0, 60)} sellerById={sellerById} mode="transit" />
      </section>

      {/* Frozen */}
      {frozen.length > 0 && (
        <section>
          <h2 className="font-serif text-h3 mb-4">Frozen</h2>
          <HoldTable holds={frozen} sellerById={sellerById} mode="frozen" />
        </section>
      )}

      {/* History */}
      <section>
        <h2 className="font-serif text-h3 mb-4">Recent payouts</h2>
        {recent.length === 0 ? (
          <Card>
            <EmptyState
              title="No payouts yet."
              description="Recorded and sent payouts appear here."
            />
          </Card>
        ) : (
          <Card inset="none">
            <div className="overflow-x-auto">
              <table className="text-body-sm w-full">
                <thead className="text-label text-stone border-mist border-b uppercase tracking-[1px]">
                  <tr>
                    <th className="p-3 text-start font-normal">Seller</th>
                    <th className="p-3 text-end font-normal">Amount</th>
                    <th className="p-3 text-start font-normal">Method</th>
                    <th className="p-3 text-start font-normal">Status</th>
                    <th className="p-3 text-start font-normal">UTR</th>
                    <th className="p-3 text-start font-normal">Date</th>
                    <th className="p-3" />
                  </tr>
                </thead>
                <tbody className="divide-mist divide-y">
                  {recent.map((p) => (
                    <tr key={p.id}>
                      <td className="p-3">
                        <Link href={`/admin/sellers/${p.sellerId}`} className="hover:underline">
                          {p.sellerName ?? "—"}
                        </Link>
                        <span className="text-caption text-stone block">
                          {p.holdIds.length} order{p.holdIds.length === 1 ? "" : "s"}
                        </span>
                      </td>
                      <td className="p-3 text-end font-mono tabular-nums">
                        {inr(p.amountInrMinor)}
                      </td>
                      <td className="p-3 capitalize">{p.provider}</td>
                      <td className="p-3">
                        <PayoutStatus status={p.status} />
                        {p.failureReason && (
                          <span
                            className="text-caption text-brick block max-w-[220px] truncate"
                            title={p.failureReason}
                          >
                            {p.failureReason}
                          </span>
                        )}
                      </td>
                      <td className="p-3 font-mono">{p.utr ?? "—"}</td>
                      <td className="text-stone p-3 whitespace-nowrap">
                        {formatDate(p.settledAt ?? p.scheduledAt)}
                      </td>
                      <td className="p-3">
                        {p.status === "scheduled" && p.provider !== "manual" && (
                          <ActionForm action={retryPayoutAction} showInline={false}>
                            <input type="hidden" name="payoutId" value={p.id} />
                            <SubmitButton variant="ghost" pendingLabel="Retrying…">
                              Retry
                            </SubmitButton>
                          </ActionForm>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </section>
    </div>
  );
}

function StageTile({
  label,
  amount,
  note,
  tone,
}: {
  label: string;
  amount: number;
  note: string;
  tone?: "amber" | "brick";
}) {
  return (
    <Card>
      <p className="text-label text-stone uppercase tracking-[1.5px]">{label}</p>
      <p
        className={`font-serif text-h2 mt-1 tabular-nums ${
          tone === "amber" ? "text-amber" : tone === "brick" ? "text-brick" : "text-ink"
        }`}
      >
        {inr(amount)}
      </p>
      <p className="text-caption text-stone mt-1">{note}</p>
    </Card>
  );
}

function PayoutStatus({ status }: { status: string }) {
  const tone =
    status === "paid"
      ? "bg-sage/15 text-sage"
      : status === "failed" || status === "reversed"
        ? "bg-brick/10 text-brick"
        : "bg-amber/15 text-amber";
  return (
    <span className={`text-caption inline-flex rounded-full px-2 py-0.5 capitalize ${tone}`}>
      {status}
    </span>
  );
}

function HoldTable({
  holds,
  sellerById,
  mode,
}: {
  holds: LedgerHold[];
  sellerById: Map<string, { businessName: string | null; ownerName: string | null }>;
  mode: "window" | "transit" | "frozen";
}) {
  if (holds.length === 0) {
    return (
      <Card>
        <p className="text-body-sm text-stone">Nothing here.</p>
      </Card>
    );
  }
  return (
    <Card inset="none">
      <ul className="divide-mist divide-y">
        {holds.map((h) => {
          const s = sellerById.get(h.sellerId);
          return (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <Link
                  href={`/admin/orders/${h.orderNumber}`}
                  className="font-mono text-body-sm hover:underline"
                >
                  {h.orderNumber}
                </Link>
                <span className="text-body-sm text-stone ms-2">
                  {s?.businessName ?? s?.ownerName ?? "—"}
                </span>
                <p className="text-caption text-stone">
                  {mode === "window" && h.releaseAt && `releases ${formatDate(h.releaseAt)}`}
                  {mode === "transit" && `placed ${formatDate(h.placedAt)}`}
                  {mode === "frozen" && (h.frozenReason ?? "frozen")}
                  {h.payout.model === "legacy" && " · legacy terms (8% commission)"}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-body-sm tabular-nums">
                  {inr(h.payout.payoutInrMinor)}
                </span>
                {mode === "frozen" ? (
                  <ActionForm action={unfreezeHold} showInline={false}>
                    <input type="hidden" name="holdId" value={h.id} />
                    <SubmitButton variant="ghost" pendingLabel="…">
                      Unfreeze
                    </SubmitButton>
                  </ActionForm>
                ) : (
                  <details className="relative">
                    <summary className="text-caption text-stone hover:text-ink cursor-pointer list-none">
                      Actions ▾
                    </summary>
                    <div className="border-mist bg-paper absolute end-0 z-10 mt-2 w-72 rounded-card border p-3 shadow-lg">
                      {mode === "window" && (
                        <ActionForm
                          action={releaseHoldNow}
                          confirm="Release this money to ready-to-pay now?"
                        >
                          <input type="hidden" name="holdId" value={h.id} />
                          <input
                            name="reason"
                            required
                            minLength={8}
                            placeholder="Why release early?"
                            className="border-mist text-body-sm mb-2 w-full rounded-card border px-2 py-1.5"
                          />
                          <SubmitButton pendingLabel="Releasing…">Release now</SubmitButton>
                        </ActionForm>
                      )}
                      <ActionForm action={freezeHold} className="mt-3">
                        <input type="hidden" name="holdId" value={h.id} />
                        <input
                          name="reason"
                          required
                          minLength={8}
                          placeholder="Why freeze? (dispute, investigation…)"
                          className="border-mist text-body-sm mb-2 w-full rounded-card border px-2 py-1.5"
                        />
                        <SubmitButton variant="secondary" pendingLabel="Freezing…">
                          Freeze
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
