import Link from "next/link";
import { EarningStatus, earningKindLabel } from "@/components/ambassadors/EarningStatus";
import { ShareLink } from "@/components/ambassadors/ShareLink";
import { loadActivityStats, loadEarnings, loadEarningTotals } from "@/lib/ambassadors/dashboard";
import { commissionBpsFor } from "@/lib/ambassadors/queries";
import { requireAmbassador } from "@/lib/ambassadors/session";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { resolveCurrency } from "@/lib/preferences/currency";
import { getSettings } from "@/lib/settings";
import { bpsLabel } from "@/lib/settings/schema";
import { siteInfo } from "@/lib/site-info";

export const metadata = { title: "Ambassador studio" };

/**
 * /ambassador — the studio home: what you've earned, what's on its way,
 * your link, and how close you are to the next payout.
 */
export default async function AmbassadorOverviewPage() {
  const { ambassador } = await requireAmbassador("/ambassador");
  const [settings, totals, activity, recent, currency] = await Promise.all([
    getSettings("ambassadors"),
    loadEarningTotals(ambassador.id),
    loadActivityStats(ambassador.id),
    loadEarnings(ambassador.id, 6),
    resolveCurrency(),
  ]);
  const rate = bpsLabel(commissionBpsFor(ambassador, settings.commissionBps));
  const fx = staticFxSnapshot();
  const money = (paise: number) => {
    const inr = formatCurrency(paise, "INR", { fromMinor: true });
    if (currency === "INR") return inr;
    return `${inr} · ≈ ${formatCurrency(convertInrMinor(paise, currency, fx), currency, { fromMinor: true })}`;
  };
  const storeLink = `${siteInfo.url}/a/${ambassador.code}`;
  const toMinimum = Math.max(0, settings.minPayoutInrMinor - totals.availableInrMinor);
  const progress = Math.min(
    100,
    Math.round((totals.availableInrMinor / Math.max(1, settings.minPayoutInrMinor)) * 100),
  );
  const active = ambassador.status === "active";

  return (
    <div className="flex flex-col gap-10">
      <section className="grid gap-3 sm:grid-cols-3">
        <Tile
          label="Ready to pay"
          value={money(totals.availableInrMinor)}
          note="Confirmed — delivered and past the return window"
          emphasis
        />
        <Tile
          label="On its way"
          value={money(totals.pendingInrMinor)}
          note="Confirmed once the pieces are delivered"
        />
        <Tile label="Paid to you" value={money(totals.paidInrMinor)} note="All-time" />
      </section>

      <section className="border-mist bg-paper rounded-card border p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-serif text-h3 text-ink">Next payout</h2>
          <Link
            href="/ambassador/payouts"
            className="text-body-sm text-ink underline underline-offset-4"
          >
            {ambassador.payoutMethod ? "Payout details" : "Add payout details"}
          </Link>
        </div>
        <div className="bg-bone-d mt-3 h-2 overflow-hidden rounded-full" aria-hidden>
          <div className="bg-sage h-full" style={{ width: `${progress}%` }} />
        </div>
        <p className="text-body-sm text-stone mt-2">
          {toMinimum === 0
            ? "You've passed the payout minimum — your confirmed earnings go out in the next monthly payout."
            : `${formatCurrency(toMinimum, "INR", { fromMinor: true })} more in confirmed earnings reaches the ${formatCurrency(settings.minPayoutInrMinor, "INR", { fromMinor: true })} payout minimum.`}
          {!ambassador.payoutMethod && " Add your bank, UPI or PayPal details so we can pay you."}
        </p>
      </section>

      {active && (
        <section className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="border-mist bg-paper rounded-card border p-5">
            <h2 className="font-serif text-h3 text-ink mb-1">Your haat link</h2>
            <p className="text-body-sm text-stone mb-4">
              Anyone who buys within {settings.cookieDays} days of tapping it earns you {rate} of
              the maker's price on their whole order.
            </p>
            <ShareLink
              url={storeLink}
              text="I love what India's makers are doing on haat — take a look:"
              label="Store link"
            />
            <p className="text-caption text-stone mt-3">
              Linking to one piece? Add{" "}
              <span className="text-ink font-mono">?amb={ambassador.code}</span> to any haat page,
              or use the share buttons in{" "}
              <Link href="/ambassador/share" className="underline underline-offset-4">
                Share &amp; earn
              </Link>
              .
            </p>
          </div>
          <div className="border-mist bg-paper rounded-card border p-5">
            <h2 className="font-serif text-h3 text-ink mb-4">Last 30 days</h2>
            <dl className="grid grid-cols-3 gap-3">
              <Stat label="Link visits" value={String(activity.clicks30)} />
              <Stat label="Orders" value={String(activity.orders30)} />
              <Stat
                label="Conversion"
                value={
                  activity.conversion30 === null
                    ? "—"
                    : `${(activity.conversion30 * 100).toFixed(1)}%`
                }
              />
            </dl>
            <p className="text-caption text-stone mt-4">
              All-time: {activity.clicksAll} visits · {activity.ordersAll} orders
            </p>
          </div>
        </section>
      )}

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-serif text-h3 text-ink">Recent earnings</h2>
          <Link
            href="/ambassador/earnings"
            className="text-body-sm text-ink underline underline-offset-4"
          >
            All earnings
          </Link>
        </div>
        {recent.length === 0 ? (
          <p className="border-mist bg-paper rounded-card text-body-sm text-stone border p-5">
            Nothing yet. Share your link or a piece you love — your first earning appears here the
            moment someone orders.
          </p>
        ) : (
          <ul className="border-mist bg-paper divide-mist rounded-card divide-y border">
            {recent.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
                <div className="min-w-0">
                  <p className="text-body-sm text-ink truncate">
                    {earningKindLabel(e.kind)}
                    {e.itemTitle && <span className="text-stone"> · {e.itemTitle}</span>}
                  </p>
                  <p className="text-caption text-stone">{formatDate(e.createdAt)}</p>
                </div>
                <div className="text-end">
                  <p className="text-body-sm text-ink font-mono tabular-nums">
                    {formatCurrency(e.amountInrMinor, "INR", { fromMinor: true })}
                  </p>
                  <EarningStatus status={e.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Tile({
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
      <p className={`font-serif text-h3 mt-1 tabular-nums ${emphasis ? "text-sage" : "text-ink"}`}>
        {value}
      </p>
      <p className="text-caption text-stone mt-1">{note}</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-caption text-stone">{label}</dt>
      <dd className="font-serif text-h3 text-ink tabular-nums">{value}</dd>
    </div>
  );
}
