import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { listCampaignsForAdmin } from "@/lib/ads/queries";
import { campaignCost } from "@/lib/ads/rules";
import { requireAdmin } from "@/lib/auth/session";
import type { AdCampaignStatus } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { getSettings } from "@/lib/settings";
import { bpsLabel } from "@/lib/settings/schema";

export const metadata = { title: "Seller ads — Admin", robots: { index: false, follow: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

const VIEWS: Array<{ key: string; label: string; statuses: AdCampaignStatus[] | null }> = [
  { key: "action", label: "Needs action", statuses: ["requested", "approved"] },
  { key: "progress", label: "In progress", statuses: ["in_review", "proposed", "live"] },
  { key: "finished", label: "Finished", statuses: ["completed", "declined", "cancelled"] },
  { key: "all", label: "All", statuses: null },
];

const STATUS_LABEL: Record<AdCampaignStatus, string> = {
  requested: "New request",
  in_review: "Planning",
  proposed: "Plan sent",
  approved: "Approved — launch",
  live: "Live",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Withdrawn",
};

/**
 * /admin/ads — haat Ads queue. Sellers ask the ads team to run campaigns;
 * the team plans, collects the budget, launches and reports. "Needs
 * action" = new requests to plan + approved plans waiting to go live.
 */
export default async function AdminAdsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/ads");
  const sp = await searchParams;
  const view = VIEWS.find((v) => v.key === sp.view) ?? VIEWS[0];
  const [rows, settings] = await Promise.all([
    listCampaignsForAdmin(view.statuses),
    getSettings("ads"),
  ]);
  // Queues read oldest-first (fair); history reads newest-first.
  const ordered = view.key === "action" || view.key === "progress" ? rows : [...rows].reverse();

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-label text-stone uppercase tracking-[2px]">Growth</p>
        <h1 className="font-serif text-h1 mt-1">Seller ads</h1>
        <p className="text-body-sm text-stone mt-2 max-w-prose">
          haat Ads — campaigns our team runs for sellers. Current terms: team fee{" "}
          {bpsLabel(settings.managementFeeBps)} of ad spend
          {settings.coInvestBps > 0 ? `, haat co-invests ${bpsLabel(settings.coInvestBps)}` : ""},
          minimum {inr(settings.minMonthlyBudgetInrMinor)} a month
          {settings.enabled ? "" : " — new requests are paused"}.{" "}
          <Link href="/admin/settings#ads" className="underline underline-offset-4">
            Change terms
          </Link>
        </p>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="Queue">
        {VIEWS.map((v) => (
          <Link
            key={v.key}
            href={`/admin/ads?view=${v.key}`}
            aria-current={v.key === view.key ? "page" : undefined}
            className={`text-body-sm rounded-full border px-3 py-1.5 ${
              v.key === view.key
                ? "bg-ink text-paper border-ink"
                : "border-mist bg-paper hover:border-ink"
            }`}
          >
            {v.label}
          </Link>
        ))}
      </nav>

      {ordered.length === 0 ? (
        <Card>
          <EmptyState
            title={
              view.key === "action" ? "Nothing waiting on the ads team." : "No campaigns here."
            }
            description="Sellers request campaigns from Ads in their studio (/seller/ads)."
          />
        </Card>
      ) : (
        <Card inset="none">
          <div className="overflow-x-auto">
            <table className="text-body-sm w-full min-w-[760px]">
              <thead className="text-label text-stone border-mist border-b uppercase tracking-[1px]">
                <tr>
                  <th className="p-3 text-start font-normal">Campaign</th>
                  <th className="p-3 text-start font-normal">Seller</th>
                  <th className="p-3 text-start font-normal">Status</th>
                  <th className="p-3 text-end font-normal">Budget</th>
                  <th className="p-3 text-start font-normal">Markets</th>
                  <th className="p-3 text-start font-normal">Requested</th>
                </tr>
              </thead>
              <tbody className="divide-mist divide-y">
                {ordered.map(({ campaign: c, sellerName, sellerCity, sellerState }) => {
                  const cost = campaignCost({
                    monthlyBudgetInrMinor: c.monthlyBudgetInrMinor,
                    durationDays: c.durationDays,
                    managementFeeBps: c.managementFeeBps,
                    coInvestBps: c.coInvestBps,
                  });
                  return (
                    <tr key={c.id} className="hover:bg-bone/40">
                      <td className="p-3">
                        <Link
                          href={`/admin/ads/${c.id}`}
                          className="text-ink font-medium font-mono hover:underline"
                        >
                          {c.code}
                        </Link>
                        <span className="text-caption text-stone block capitalize">
                          {c.goal.replace("_", " ")} · {c.productIds.length} pieces
                        </span>
                      </td>
                      <td className="p-3">
                        {sellerName ?? "—"}
                        <span className="text-caption text-stone block">
                          {[sellerCity, sellerState].filter(Boolean).join(", ")}
                        </span>
                      </td>
                      <td className="p-3">{STATUS_LABEL[c.status]}</td>
                      <td className="p-3 text-end font-mono">
                        {inr(c.monthlyBudgetInrMinor)}/mo
                        <span className="text-caption text-stone block">
                          {c.durationDays}d · seller pays {inr(cost.sellerPaysInrMinor)}
                        </span>
                      </td>
                      <td className="text-stone p-3">{c.markets.join(", ")}</td>
                      <td className="text-stone p-3">{formatDate(c.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
