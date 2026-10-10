import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { loadAmbassadorDirectory } from "@/lib/ambassadors/dashboard";
import { requireAdmin } from "@/lib/auth/session";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { getSettings } from "@/lib/settings";
import { bpsLabel } from "@/lib/settings/schema";

export const metadata = { title: "Ambassadors — Admin" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const STATUSES = ["pending", "active", "paused", "rejected", "all"] as const;
const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

/**
 * /admin/ambassadors — applications to review (default tab) and everyone
 * in the programme with their numbers.
 */
export default async function AdminAmbassadorsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireAdmin("/admin/ambassadors");
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as (typeof STATUSES)[number])
    ? (sp.status as (typeof STATUSES)[number])
    : "pending";
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  const [rows, settings] = await Promise.all([
    loadAmbassadorDirectory({ status, q }),
    getSettings("ambassadors"),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-label text-stone uppercase tracking-[2px]">People</p>
          <h1 className="font-serif text-h1 mt-1">Ambassadors</h1>
          <p className="text-body-sm text-stone mt-2 max-w-prose">
            Programme rate {bpsLabel(settings.commissionBps)} of the maker's price ·{" "}
            {settings.cookieDays}-day attribution · payouts from {inr(settings.minPayoutInrMinor)}
            {settings.enabled ? "" : " · PROGRAMME PAUSED"}.{" "}
            <Link href="/admin/settings" className="underline underline-offset-4">
              Change
            </Link>
          </p>
        </div>
        <Link
          href="/admin/ambassadors/payouts"
          className="border-ink text-ink hover:bg-bone-d inline-flex h-9 items-center rounded-card border px-3 text-[13px]"
        >
          Ambassador payouts →
        </Link>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-2" aria-label="Status">
          {STATUSES.map((s) => (
            <Link
              key={s}
              href={`/admin/ambassadors?status=${s}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              className={`text-body-sm rounded-full border px-3 py-1.5 capitalize ${
                status === s
                  ? "bg-ink text-paper border-ink"
                  : "border-mist bg-paper hover:border-ink"
              }`}
            >
              {s}
            </Link>
          ))}
        </nav>
        <form method="get" className="flex gap-2">
          <input type="hidden" name="status" value={status} />
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Name or code…"
            className="border-mist bg-paper text-body-sm h-9 rounded-card border px-3"
          />
        </form>
      </div>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title={status === "pending" ? "No applications waiting." : "No ambassadors here."}
            description="Applications arrive from haatglobal.com/ambassadors."
          />
        </Card>
      ) : (
        <Card inset="none">
          <div className="overflow-x-auto">
            <table className="text-body-sm w-full">
              <thead className="text-label text-stone border-mist border-b uppercase tracking-[1px]">
                <tr>
                  <th className="p-3 text-start font-normal">Ambassador</th>
                  <th className="p-3 text-start font-normal">Status</th>
                  <th className="p-3 text-start font-normal">Reach</th>
                  <th className="p-3 text-end font-normal">Visits</th>
                  <th className="p-3 text-end font-normal">Orders</th>
                  <th className="p-3 text-end font-normal">Earned</th>
                  <th className="p-3 text-end font-normal">Unpaid</th>
                  <th className="p-3 text-start font-normal">Applied</th>
                </tr>
              </thead>
              <tbody className="divide-mist divide-y">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-bone/40">
                    <td className="p-3">
                      <Link
                        href={`/admin/ambassadors/${r.id}`}
                        className="text-ink font-medium hover:underline"
                      >
                        {r.displayName}
                      </Link>
                      <span className="text-caption text-stone block font-mono">
                        {r.code}
                        {r.countryCode ? ` · ${r.countryCode}` : ""}
                        {r.commissionBpsOverride !== null
                          ? ` · ${bpsLabel(r.commissionBpsOverride)}`
                          : ""}
                      </span>
                    </td>
                    <td className="p-3 capitalize">{r.status}</td>
                    <td className="text-stone p-3">
                      {(r.channels ?? []).slice(0, 3).join(", ")}
                      {r.audienceSize && (
                        <span className="block text-caption">
                          {r.audienceSize.replace("_", "–")}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-end font-mono">{r.clicks}</td>
                    <td className="p-3 text-end font-mono">{r.orders}</td>
                    <td className="p-3 text-end font-mono">{inr(r.earned)}</td>
                    <td className="p-3 text-end font-mono">{inr(r.available)}</td>
                    <td className="text-stone p-3 whitespace-nowrap">{formatDate(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
