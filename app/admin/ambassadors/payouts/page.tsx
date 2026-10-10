import { and, desc, eq, isNull, sql } from "drizzle-orm";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { recordAmbassadorPayout } from "@/lib/admin/ambassador-actions";
import { requireAdmin } from "@/lib/auth/session";
import { decryptField } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { ambassadorEarnings, ambassadorPayouts, ambassadors } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { getSettings } from "@/lib/settings";

export const metadata = {
  title: "Ambassador payouts — Admin",
  robots: { index: false, follow: false },
};

const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

/**
 * /admin/ambassadors/payouts — who is owed, how to pay them, and a record
 * of what was paid. Payouts are made outside haat (bank, UPI, PayPal) and
 * recorded here with the reference, which settles every confirmed earning
 * at once.
 */
export default async function AdminAmbassadorPayoutsPage() {
  await requireAdmin("/admin/ambassadors/payouts");
  const settings = await getSettings("ambassadors");

  const balances = await db
    .select({
      id: ambassadors.id,
      displayName: ambassadors.displayName,
      code: ambassadors.code,
      status: ambassadors.status,
      countryCode: ambassadors.countryCode,
      method: ambassadors.payoutMethod,
      accountName: ambassadors.payoutAccountName,
      ifsc: ambassadors.payoutIfsc,
      accountEnc: ambassadors.payoutAccountNumberEncrypted,
      upi: ambassadors.payoutUpiId,
      paypal: ambassadors.payoutPaypalEmail,
      panEnc: ambassadors.payoutPanEncrypted,
      due: sql<number>`SUM(${ambassadorEarnings.amountInrMinor})::bigint`,
      count: sql<number>`COUNT(*)::int`,
    })
    .from(ambassadorEarnings)
    .innerJoin(ambassadors, eq(ambassadors.id, ambassadorEarnings.ambassadorId))
    .where(and(eq(ambassadorEarnings.status, "approved"), isNull(ambassadorEarnings.payoutId)))
    .groupBy(ambassadors.id)
    .orderBy(desc(sql`SUM(${ambassadorEarnings.amountInrMinor})`));

  const history = await db
    .select({
      id: ambassadorPayouts.id,
      ambassadorId: ambassadorPayouts.ambassadorId,
      name: ambassadors.displayName,
      amount: ambassadorPayouts.amountInrMinor,
      tds: ambassadorPayouts.tdsInrMinor,
      method: ambassadorPayouts.method,
      reference: ambassadorPayouts.reference,
      paidAt: ambassadorPayouts.paidAt,
    })
    .from(ambassadorPayouts)
    .innerJoin(ambassadors, eq(ambassadors.id, ambassadorPayouts.ambassadorId))
    .orderBy(desc(ambassadorPayouts.paidAt))
    .limit(50);

  const due = balances.filter((b) => Number(b.due) >= settings.minPayoutInrMinor);
  const building = balances.filter((b) => Number(b.due) < settings.minPayoutInrMinor);
  const today = new Date().toISOString().slice(0, 10);
  const decrypt = (v: string | null) => {
    if (!v) return null;
    try {
      return decryptField(v);
    } catch {
      return null;
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <header>
        <p className="text-label text-stone uppercase tracking-[2px]">Growth</p>
        <h1 className="font-serif text-h1 mt-1">Ambassador payouts</h1>
        <p className="text-body-sm text-stone mt-2 max-w-prose">
          Confirmed earnings (delivered, past the buyer's window) above{" "}
          {inr(settings.minPayoutInrMinor)}. Pay each ambassador by bank, UPI or PayPal, then record
          the reference here — that marks every confirmed earning paid and notifies them. For Indian
          residents, deduct TDS under s.194H once their annual commission crosses the threshold.
        </p>
      </header>

      {due.length === 0 ? (
        <Card>
          <EmptyState
            title="Nobody is due a payout."
            description="Balances above the minimum appear here."
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {due.map((b) => {
            const account = decrypt(b.accountEnc);
            const pan = decrypt(b.panEnc);
            return (
              <li key={b.id}>
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <Link
                        href={`/admin/ambassadors/${b.id}`}
                        className="font-serif text-h4 hover:underline"
                      >
                        {b.displayName}
                      </Link>
                      <p className="text-caption text-stone font-mono">
                        {b.code} · {b.countryCode ?? "—"} · {b.count} earnings
                        {b.status !== "active" ? ` · ${b.status}` : ""}
                      </p>
                      <p className="text-body-sm mt-2 font-mono">
                        {!b.method && (
                          <span className="text-brick">
                            No payout details yet — ask them to add some.
                          </span>
                        )}
                        {b.method === "bank_in" &&
                          `${b.accountName} · ${b.ifsc} · ${account ?? "unreadable"}`}
                        {b.method === "upi" && `${b.accountName} · UPI ${b.upi}`}
                        {b.method === "paypal" && `${b.accountName} · PayPal ${b.paypal}`}
                        {pan && ` · PAN ${pan}`}
                      </p>
                    </div>
                    <p className="font-serif text-h2 tabular-nums">{inr(Number(b.due))}</p>
                  </div>
                  {b.method && (
                    <ActionForm
                      action={recordAmbassadorPayout}
                      confirm={`Record ${inr(Number(b.due))} paid to ${b.displayName}? Do this after the transfer has gone out.`}
                      className="border-mist mt-4 grid gap-2 border-t pt-4 md:grid-cols-[2fr_1fr_1fr_auto]"
                    >
                      <input type="hidden" name="ambassadorId" value={b.id} />
                      <input
                        name="reference"
                        required
                        placeholder={
                          b.method === "paypal" ? "PayPal transaction id" : "UTR / reference"
                        }
                        className="border-mist bg-paper text-body-sm rounded-card border px-3 py-2 font-mono"
                      />
                      <input
                        type="date"
                        name="paidOn"
                        defaultValue={today}
                        max={today}
                        aria-label="Paid on"
                        className="border-mist bg-paper text-body-sm rounded-card border px-2 py-2"
                      />
                      <input
                        name="tdsRupees"
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="TDS ₹ (if any)"
                        className="border-mist bg-paper text-body-sm rounded-card border px-3 py-2"
                      />
                      {b.method === "paypal" && (
                        <>
                          <input
                            name="paidCurrency"
                            placeholder="Currency sent (USD)"
                            maxLength={3}
                            className="border-mist bg-paper text-body-sm rounded-card border px-3 py-2 uppercase md:col-span-1"
                          />
                          <input
                            name="paidAmount"
                            type="number"
                            step="0.01"
                            placeholder="Amount sent"
                            className="border-mist bg-paper text-body-sm rounded-card border px-3 py-2 md:col-span-2"
                          />
                        </>
                      )}
                      <SubmitButton pendingLabel="Recording…">Mark paid</SubmitButton>
                    </ActionForm>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {building.length > 0 && (
        <section>
          <h2 className="font-serif text-h3 mb-3">Below the minimum</h2>
          <Card inset="none">
            <ul className="divide-mist text-body-sm divide-y">
              {building.map((b) => (
                <li key={b.id} className="flex justify-between p-3">
                  <Link href={`/admin/ambassadors/${b.id}`} className="hover:underline">
                    {b.displayName}
                  </Link>
                  <span className="font-mono">{inr(Number(b.due))}</span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      <section>
        <h2 className="font-serif text-h3 mb-3">Recent payouts</h2>
        {history.length === 0 ? (
          <Card>
            <p className="text-body-sm text-stone">None yet.</p>
          </Card>
        ) : (
          <Card inset="none">
            <ul className="divide-mist text-body-sm divide-y">
              {history.map((h) => (
                <li key={h.id} className="flex flex-wrap justify-between gap-2 p-3">
                  <span>
                    {formatDate(h.paidAt)} ·{" "}
                    <Link href={`/admin/ambassadors/${h.ambassadorId}`} className="hover:underline">
                      {h.name}
                    </Link>{" "}
                    · {h.method} · <span className="font-mono">{h.reference}</span>
                  </span>
                  <span className="font-mono">
                    {inr(h.amount - h.tds)}
                    {h.tds > 0 ? ` (TDS ${inr(h.tds)})` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </div>
  );
}
