import Link from "next/link";
import {
  buildSearchHref,
  SELLER_TIERS,
  type SearchQuery,
  SHIP_TO_COUNTRIES,
} from "@/lib/buyer/search-query";

/**
 * <SearchFilters /> — sticky sidebar mirroring the category-page sidebar.
 *
 * Same shape, same vocabulary (gi, price band, tier, ship-to, sort) so the
 * mental model carries page to page. The form preserves the query string
 * `q` through a hidden input so applying a filter doesn't lose the user's
 * search.
 */
export function SearchFilters({
  query,
  resultCount,
  clearAllHref,
}: {
  query: SearchQuery;
  resultCount: number;
  clearAllHref: string;
}) {
  const isFiltered =
    query.giOnly ||
    query.priceMinInr !== null ||
    query.priceMaxInr !== null ||
    query.tiers.length > 0 ||
    query.shipTo !== null ||
    query.orderMode !== null;

  return (
    <form action="/search" method="get" className="text-body-sm text-ink">
      <header className="border-mist mb-5 flex items-baseline justify-between border-b pb-3">
        <h2 className="font-serif text-h3">Refine</h2>
        <span className="text-caption text-stone">{resultCount} pieces</span>
      </header>

      <section className="mb-6">
        <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Sort</p>
        <SortLinks query={query} />
      </section>

      <section className="mb-6">
        <label className="hover:text-madder flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            name="gi"
            value="1"
            defaultChecked={query.giOnly}
            className="border-mist accent-ink h-4 w-4 rounded-xs border"
          />
          <span>GI Tag certified only</span>
        </label>
      </section>

      <fieldset className="mb-6">
        <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
          Order type
        </legend>
        <ul className="flex flex-col gap-1.5">
          {ORDER_TYPE_OPTIONS.map((o) => (
            <li key={o.value || "any"}>
              <label className="hover:text-madder flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="order"
                  value={o.value}
                  defaultChecked={(query.orderMode ?? "") === o.value}
                  className="border-mist accent-ink h-4 w-4 border"
                />
                <span>{o.label}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <fieldset className="mb-6">
        <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Price (₹)</legend>
        <div className="flex items-center gap-2">
          <input
            type="number"
            name="pmin"
            inputMode="numeric"
            min={0}
            placeholder="Min"
            defaultValue={query.priceMinInr ?? ""}
            className="border-mist bg-paper text-body-sm w-full rounded-xs border px-2 py-1.5"
          />
          <span className="text-stone">–</span>
          <input
            type="number"
            name="pmax"
            inputMode="numeric"
            min={0}
            placeholder="Max"
            defaultValue={query.priceMaxInr ?? ""}
            className="border-mist bg-paper text-body-sm w-full rounded-xs border px-2 py-1.5"
          />
        </div>
      </fieldset>

      <fieldset className="mb-6">
        <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
          Seller tier
        </legend>
        <ul className="flex flex-col gap-1.5">
          {SELLER_TIERS.map((t) => {
            const checked = query.tiers.includes(t);
            return (
              <li key={t}>
                <label className="hover:text-madder flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    name="tier"
                    value={t}
                    defaultChecked={checked}
                    className="border-mist accent-ink h-4 w-4 rounded-xs border"
                  />
                  <span>{tierLabel(t)}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <fieldset className="mb-6">
        <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Ships to</legend>
        <select
          name="shipTo"
          defaultValue={query.shipTo ?? ""}
          className="border-mist bg-paper text-body-sm w-full rounded-xs border px-2 py-1.5"
        >
          <option value="">Anywhere we serve</option>
          {SHIP_TO_COUNTRIES.map((c) => (
            <option key={c} value={c}>
              {countryLabel(c)}
            </option>
          ))}
        </select>
      </fieldset>

      {/* Preserve q + sort across filter submits. */}
      <input type="hidden" name="q" value={query.q} />
      <input type="hidden" name="sort" value={query.sort} />

      <div className="border-mist mt-6 flex items-center gap-3 border-t pt-4">
        <button
          type="submit"
          className="bg-ink text-paper hover:bg-ink/90 rounded-xs px-4 py-2 text-body-sm font-medium"
        >
          Apply
        </button>
        {isFiltered && (
          <Link
            href={clearAllHref}
            className="text-stone hover:text-ink text-body-sm underline-offset-4 hover:underline"
          >
            Clear all
          </Link>
        )}
      </div>
    </form>
  );
}

function SortLinks({ query }: { query: SearchQuery }) {
  const options: Array<{ value: SearchQuery["sort"]; label: string; disabled?: boolean }> = [
    ...(query.q ? [{ value: "relevance" as const, label: "Most relevant" }] : []),
    { value: "recent", label: "New arrivals" },
    { value: "price-asc", label: "Price · low to high" },
    { value: "price-desc", label: "Price · high to low" },
    { value: "ers", label: "Best Export Readiness" },
  ];
  return (
    <ul className="flex flex-col gap-1.5">
      {options.map((o) => {
        const active = query.sort === o.value;
        const href = buildSearchHref({ ...query, sort: o.value, page: 1 });
        return (
          <li key={o.value}>
            <Link
              href={href}
              className={
                active
                  ? "text-ink underline-offset-4 underline"
                  : "text-stone hover:text-ink underline-offset-4 hover:underline"
              }
              aria-current={active ? "page" : undefined}
            >
              {o.label}
            </Link>
          </li>
        );
      })}
      <li
        className="text-stone/50 mt-1 cursor-not-allowed text-caption"
        title="Most loved unlocks once pieces gather reviews"
      >
        Most loved · soon
      </li>
    </ul>
  );
}

const ORDER_TYPE_OPTIONS: Array<{ value: "" | "simple" | "bulk"; label: string }> = [
  { value: "", label: "Any" },
  { value: "simple", label: "Single order" },
  { value: "bulk", label: "Bulk quote" },
];

function tierLabel(t: "new" | "verified" | "trade"): string {
  switch (t) {
    case "new":
      return "New";
    case "verified":
      return "haat verified";
    case "trade":
      return "haat trade";
  }
}

function countryLabel(c: string): string {
  const labels: Record<string, string> = {
    US: "United States",
    GB: "United Kingdom",
    AE: "United Arab Emirates",
    CA: "Canada",
    AU: "Australia",
    SG: "Singapore",
    DE: "Germany",
    FR: "France",
  };
  return labels[c] ?? c;
}
