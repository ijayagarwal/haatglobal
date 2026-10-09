import { CategoryDemandSummary } from "@/components/admin/CategoryDemandSummary";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireAdmin } from "@/lib/auth/session";
import { loadCategoryRequestSummary } from "@/lib/category-requests/queries";
import { formatDate } from "@/lib/i18n/format";

export const metadata = { title: "Admin · Category demand" };

/**
 * /admin/category-requests — what buyers are asking us to stock next.
 *
 * Upvote tallies for the not-yet-live categories + the free-text suggestions,
 * with an on-demand AI summary. Feeds the call on which category to make live
 * next (lib/categories/live.ts).
 */
export default async function AdminCategoryRequestsPage() {
  // Page-level check: layouts don't re-run on client navigation, so the
  // layout's requireAdmin alone doesn't guard this page's data.
  await requireAdmin("/admin/category-requests");
  const { tallies, suggestions, totalVotes, totalSuggestions } = await loadCategoryRequestSummary();
  const maxVotes = Math.max(1, ...tallies.map((t) => t.votes));

  return (
    <div className="flex flex-col gap-8">
      <header>
        <p className="text-label text-stone uppercase tracking-[2px]">Category demand</p>
        <h1 className="font-serif text-h1 mt-1">What buyers want next</h1>
        <p className="text-body-sm text-stone mt-2 max-w-prose">
          {totalVotes} {totalVotes === 1 ? "vote" : "votes"} · {totalSuggestions}{" "}
          {totalSuggestions === 1 ? "suggestion" : "suggestions"} collected at{" "}
          <span className="font-mono">/requests</span>. Use this to decide which category to make
          live next.
        </p>
      </header>

      <CategoryDemandSummary />

      <section>
        <h2 className="font-serif text-h3 mb-3">Votes by category</h2>
        {tallies.length === 0 ? (
          <Card>
            <EmptyState
              title="No votes yet."
              description="When buyers upvote a not-yet-live category at /requests, the tally lands here."
            />
          </Card>
        ) : (
          <ul className="flex flex-col gap-2">
            {tallies.map((t) => (
              <li
                key={t.slug}
                className="border-mist bg-paper rounded-card flex items-center gap-4 border p-3"
              >
                <span className="text-body text-ink w-48 shrink-0 truncate">{t.nameEn}</span>
                <span className="bg-bone-d relative h-2 flex-1 overflow-hidden rounded-pill">
                  <span
                    className="bg-ink absolute inset-y-0 start-0 rounded-pill"
                    style={{ width: `${Math.round((t.votes / maxVotes) * 100)}%` }}
                  />
                </span>
                <span className="text-body-sm text-ink w-10 shrink-0 text-end font-mono tabular-nums">
                  {t.votes}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="font-serif text-h3 mb-3">Suggestions</h2>
        {suggestions.length === 0 ? (
          <Card>
            <EmptyState
              title="No free-text suggestions yet."
              description="Anything buyers type in the 'something not here?' box at /requests shows here."
            />
          </Card>
        ) : (
          <ul className="flex flex-col gap-2">
            {suggestions.map((s) => (
              <li
                key={s.id}
                className="border-mist bg-paper rounded-card flex items-start justify-between gap-4 border p-3"
              >
                <span className="text-body-sm text-ink whitespace-pre-line">{s.note}</span>
                <span className="text-caption text-stone shrink-0">{formatDate(s.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
