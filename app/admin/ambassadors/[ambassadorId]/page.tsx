import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { EarningStatus, earningKindLabel } from "@/components/ambassadors/EarningStatus";
import { Card } from "@/components/ui/Card";
import {
  addAmbassadorAdjustment,
  decideAmbassador,
  setCommissionOverride,
} from "@/lib/admin/ambassador-actions";
import {
  loadActivityStats,
  loadEarnings,
  loadEarningTotals,
  loadPayoutHistory,
  loadResaleLinks,
} from "@/lib/ambassadors/dashboard";
import { commissionBpsFor } from "@/lib/ambassadors/queries";
import { requireAdmin } from "@/lib/auth/session";
import { decryptField } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { ambassadors, users } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { getSettings } from "@/lib/settings";
import { bpsLabel } from "@/lib/settings/schema";

export const metadata = { title: "Ambassador — Admin", robots: { index: false, follow: false } };

type Params = Promise<{ ambassadorId: string }>;
const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

export default async function AdminAmbassadorDetailPage({ params }: { params: Params }) {
  await requireAdmin("/admin/ambassadors");
  const { ambassadorId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(ambassadorId)) notFound();

  const [row] = await db
    .select({ a: ambassadors, email: users.email, phone: users.phone, userName: users.name })
    .from(ambassadors)
    .innerJoin(users, eq(users.id, ambassadors.userId))
    .where(eq(ambassadors.id, ambassadorId))
    .limit(1);
  if (!row) notFound();
  const a = row.a;

  const settings = await getSettings("ambassadors");
  const bps = commissionBpsFor(a, settings.commissionBps);
  const [totals, activity, earnings, payouts, links] = await Promise.all([
    loadEarningTotals(a.id),
    loadActivityStats(a.id),
    loadEarnings(a.id, 50),
    loadPayoutHistory(a.id),
    loadResaleLinks({
      ambassadorId: a.id,
      commissionBps: bps,
      maxMarginBps: settings.resaleMaxMarginBps,
    }),
  ]);

  let accountNumber: string | null = null;
  if (a.payoutAccountNumberEncrypted) {
    try {
      accountNumber = decryptField(a.payoutAccountNumberEncrypted);
    } catch {
      accountNumber = null;
    }
  }
  let pan: string | null = null;
  if (a.payoutPanEncrypted) {
    try {
      pan = decryptField(a.payoutPanEncrypted);
    } catch {
      pan = null;
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/admin/ambassadors"
        className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
      >
        ← All ambassadors
      </Link>
      <header>
        <p className="text-label text-stone uppercase tracking-[2px]">Ambassador · {a.status}</p>
        <h1 className="font-serif text-h1 mt-1">{a.displayName}</h1>
        <p className="text-body-sm text-stone mt-1 font-mono">
          {a.code} · {row.email}
          {row.phone ? ` · ${row.phone}` : ""} · {a.countryCode ?? "—"}
          {a.city ? `, ${a.city}` : ""}
        </p>
      </header>

      <section className="grid gap-3 sm:grid-cols-4">
        <Card>
          <p className="text-label text-stone uppercase tracking-[1.5px]">Unpaid (confirmed)</p>
          <p className="font-serif text-h2 tabular-nums">{inr(totals.availableInrMinor)}</p>
        </Card>
        <Card>
          <p className="text-label text-stone uppercase tracking-[1.5px]">Pending</p>
          <p className="font-serif text-h2 tabular-nums">{inr(totals.pendingInrMinor)}</p>
        </Card>
        <Card>
          <p className="text-label text-stone uppercase tracking-[1.5px]">Paid</p>
          <p className="font-serif text-h2 tabular-nums">{inr(totals.paidInrMinor)}</p>
        </Card>
        <Card>
          <p className="text-label text-stone uppercase tracking-[1.5px]">Visits → orders</p>
          <p className="font-serif text-h2 tabular-nums">
            {activity.clicksAll} → {activity.ordersAll}
          </p>
        </Card>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-serif text-h3 mb-3">Application</h2>
          <dl className="text-body-sm grid gap-2">
            <div>
              <dt className="text-stone">Channels</dt>
              <dd>{(a.channels ?? []).join(", ") || "—"}</dd>
            </div>
            <div>
              <dt className="text-stone">Audience</dt>
              <dd>{a.audienceSize ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-stone">Links</dt>
              <dd className="break-words whitespace-pre-line">{a.profileLinks ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-stone">How they'll share haat</dt>
              <dd className="whitespace-pre-line">{a.pitch ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-stone">Applied</dt>
              <dd>
                {formatDate(a.createdAt)}
                {a.approvedAt ? ` · approved ${formatDate(a.approvedAt)}` : ""}
              </dd>
            </div>
            {a.adminNote && (
              <div>
                <dt className="text-stone">Internal note</dt>
                <dd className="whitespace-pre-line">{a.adminNote}</dd>
              </div>
            )}
          </dl>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-3">Decision</h2>
          <ActionForm action={decideAmbassador} className="flex flex-col gap-2">
            <input type="hidden" name="ambassadorId" value={a.id} />
            <textarea
              name="message"
              rows={2}
              maxLength={600}
              placeholder="Message to the ambassador (required to reject or pause)"
              className="border-mist bg-paper text-body-sm w-full rounded-card border px-3 py-2"
            />
            <textarea
              name="note"
              rows={2}
              maxLength={1000}
              placeholder="Internal note (never shown to them)"
              className="border-mist bg-paper text-body-sm w-full rounded-card border px-3 py-2"
            />
            <div className="flex flex-wrap gap-2">
              {a.status === "pending" && (
                <>
                  <DecisionButton value="approve" label="Approve" />
                  <DecisionButton value="reject" label="Reject" secondary />
                </>
              )}
              {a.status === "active" && <DecisionButton value="pause" label="Pause" secondary />}
              {(a.status === "paused" || a.status === "rejected") && (
                <DecisionButton
                  value={a.status === "paused" ? "resume" : "approve"}
                  label={a.status === "paused" ? "Resume" : "Approve"}
                />
              )}
            </div>
          </ActionForm>

          <h3 className="text-label text-stone mt-6 mb-2 uppercase tracking-[1.5px]">
            Commission · now {bpsLabel(bps)}
            {a.commissionBpsOverride === null ? " (programme rate)" : " (custom)"}
          </h3>
          <ActionForm action={setCommissionOverride} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="ambassadorId" value={a.id} />
            <input
              name="percent"
              defaultValue={
                a.commissionBpsOverride !== null ? String(a.commissionBpsOverride / 100) : ""
              }
              placeholder={`${settings.commissionBps / 100} (blank = programme rate)`}
              className="border-mist bg-paper text-body-sm w-56 rounded-card border px-3 py-2"
            />
            <span className="text-stone text-body-sm">%</span>
            <SubmitButton variant="secondary" pendingLabel="Saving…">
              Save
            </SubmitButton>
          </ActionForm>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-serif text-h3 mb-3">Payout details</h2>
          {!a.payoutMethod ? (
            <p className="text-body-sm text-stone">Not added yet.</p>
          ) : (
            <dl className="text-body-sm grid gap-1 font-mono">
              <div>Method: {a.payoutMethod}</div>
              <div>Name: {a.payoutAccountName ?? "—"}</div>
              {a.payoutMethod === "bank_in" && (
                <>
                  <div>IFSC: {a.payoutIfsc}</div>
                  <div>Account: {accountNumber ?? `••${a.payoutAccountLast4 ?? "????"}`}</div>
                </>
              )}
              {a.payoutMethod === "upi" && <div>UPI: {a.payoutUpiId}</div>}
              {a.payoutMethod === "paypal" && <div>PayPal: {a.payoutPaypalEmail}</div>}
              {pan && <div>PAN: {pan}</div>}
            </dl>
          )}
          <p className="text-caption text-stone mt-3">
            Pay from{" "}
            <Link href="/admin/ambassadors/payouts" className="underline underline-offset-4">
              Ambassador payouts
            </Link>
            .
          </p>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-3">Manual adjustment</h2>
          <ActionForm action={addAmbassadorAdjustment} className="flex flex-col gap-2">
            <input type="hidden" name="ambassadorId" value={a.id} />
            <input
              name="amountRupees"
              type="number"
              step="0.01"
              required
              placeholder="₹ amount (negative to debit)"
              className="border-mist bg-paper text-body-sm rounded-card border px-3 py-2"
            />
            <input
              name="note"
              required
              minLength={8}
              maxLength={300}
              placeholder="Why (the ambassador sees this)"
              className="border-mist bg-paper text-body-sm rounded-card border px-3 py-2"
            />
            <div>
              <SubmitButton variant="secondary" pendingLabel="Saving…">
                Add adjustment
              </SubmitButton>
            </div>
          </ActionForm>
        </Card>
      </div>

      <Card>
        <h2 className="font-serif text-h3 mb-3">Resale pages ({links.length})</h2>
        {links.length === 0 ? (
          <p className="text-body-sm text-stone">None.</p>
        ) : (
          <ul className="divide-mist text-body-sm divide-y">
            {links.map((l) => (
              <li key={l.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  <Link href={`/r/${l.code}`} className="font-mono hover:underline" target="_blank">
                    {l.code}
                  </Link>{" "}
                  · {l.productTitle}
                </span>
                <span className="text-stone">
                  +{inr(l.effectiveMarginInrMinor)} margin · {l.viewCount} views · {l.orders} orders
                  · {l.active ? "live" : "paused"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card inset="none">
        <h2 className="font-serif text-h3 p-4 pb-0">Earnings</h2>
        {earnings.length === 0 ? (
          <p className="text-body-sm text-stone p-4">None yet.</p>
        ) : (
          <ul className="divide-mist divide-y">
            {earnings.map((e) => (
              <li
                key={e.id}
                className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2 text-body-sm"
              >
                <span>
                  {formatDate(e.createdAt)} · {earningKindLabel(e.kind)}
                  {e.orderNumber && (
                    <Link
                      href={`/admin/orders/${e.orderNumber}`}
                      className="font-mono ms-2 hover:underline"
                    >
                      {e.orderNumber}
                    </Link>
                  )}
                  {e.note && <span className="text-stone"> · {e.note}</span>}
                </span>
                <span className="flex items-baseline gap-3">
                  <span className="font-mono">{inr(e.amountInrMinor)}</span>
                  <EarningStatus status={e.status} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {payouts.length > 0 && (
        <Card>
          <h2 className="font-serif text-h3 mb-3">Payouts</h2>
          <ul className="divide-mist text-body-sm divide-y">
            {payouts.map((p) => (
              <li key={p.id} className="flex justify-between py-2">
                <span>
                  {formatDate(p.paidAt)} · {p.method} ·{" "}
                  <span className="font-mono">{p.reference}</span>
                </span>
                <span className="font-mono">
                  {inr(p.amountInrMinor)}
                  {p.tdsInrMinor > 0 ? ` (− ${inr(p.tdsInrMinor)} TDS)` : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function DecisionButton({
  value,
  label,
  secondary,
}: {
  value: string;
  label: string;
  secondary?: boolean;
}) {
  return (
    <button
      type="submit"
      name="decision"
      value={value}
      className={
        secondary
          ? "border-ink text-ink hover:bg-bone-d h-9 rounded-xs border px-3 text-[13px]"
          : "bg-ink text-paper hover:bg-ink-soft h-9 rounded-xs px-3 text-[13px]"
      }
    >
      {label}
    </button>
  );
}
