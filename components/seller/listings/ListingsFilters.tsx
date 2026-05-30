import Link from "next/link";
import { Input } from "@/components/ui/Input";
import {
  buildListingsHref,
  type ListingSort,
  type ListingStatusFilter,
} from "@/lib/seller/listings-query";

const STATUS_OPTIONS: Array<{ value: ListingStatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "review", label: "Held for review" },
  { value: "published", label: "Published" },
  { value: "archived", label: "Archived" },
];

const SORT_OPTIONS: Array<{ value: ListingSort; label: string }> = [
  { value: "recent", label: "Recent edits" },
  { value: "views", label: "Most viewed" },
  { value: "orders", label: "Most ordered" },
];

/**
 * URL-driven filters for the listings page.
 *
 * The form submits with method=GET so the query lives in the URL and
 * reloads cleanly. The status filter is a row of pills (clearer than a
 * dropdown for 5 short options); category + sort are <select>s; title
 * search is a plain <input> that submits on Enter.
 */
export function ListingsFilters({
  status,
  category,
  q,
  sort,
  categories,
}: {
  status: ListingStatusFilter;
  category: string | null;
  q: string;
  sort: ListingSort;
  categories: Array<{ slug: string; nameEn: string }>;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4">
      {/* Status pills — always-on row */}
      <nav aria-label="Filter by status" className="-mx-1 flex flex-wrap items-center gap-1">
        {STATUS_OPTIONS.map((opt) => {
          const active = status === opt.value;
          const href = buildListingsHref({ status: opt.value, category, q, sort, page: 1 });
          return (
            <Link
              key={opt.value}
              href={href}
              className={
                active
                  ? "bg-ink text-paper text-body-sm rounded-pill px-3 py-1.5"
                  : "text-stone hover:bg-bone-d hover:text-ink text-body-sm rounded-pill px-3 py-1.5 transition-colors"
              }
            >
              {opt.label}
            </Link>
          );
        })}
      </nav>

      {/* Search + category + sort */}
      <form method="get" action="/seller/listings" className="flex flex-wrap items-end gap-3">
        {/* Preserve the current status when the form submits */}
        {status !== "all" && <input type="hidden" name="status" value={status} />}

        <div className="flex-1 min-w-[200px]">
          <label
            htmlFor="listings-q"
            className="text-caption text-stone block mb-1 uppercase tracking-[1.5px]"
          >
            Search by title
          </label>
          <Input
            id="listings-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="banarasi shawl"
          />
        </div>

        <div className="min-w-[180px]">
          <label
            htmlFor="listings-category"
            className="text-caption text-stone block mb-1 uppercase tracking-[1.5px]"
          >
            Category
          </label>
          <select
            id="listings-category"
            name="category"
            defaultValue={category ?? ""}
            className="border-mist focus:border-ink bg-paper text-body rounded-input h-input border px-3 outline-none transition-colors"
          >
            <option value="">Any</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.nameEn}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[180px]">
          <label
            htmlFor="listings-sort"
            className="text-caption text-stone block mb-1 uppercase tracking-[1.5px]"
          >
            Sort
          </label>
          <select
            id="listings-sort"
            name="sort"
            defaultValue={sort}
            className="border-mist focus:border-ink bg-paper text-body rounded-input h-input border px-3 outline-none transition-colors"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          className="bg-ink text-paper hover:bg-ink-soft text-body-sm rounded-button h-input px-4 transition-colors"
        >
          Apply
        </button>
      </form>
    </div>
  );
}
