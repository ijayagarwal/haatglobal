import Link from "next/link";
import {
  buildCategoryHref,
  type CategoryQuery,
  SELLER_TIERS,
  SHIP_TO_COUNTRIES,
} from "@/lib/buyer/category-query";

/**
 * <CategoryFilters /> — Design System v2 §09 B-03 sticky filter sidebar.
 *
 * GET form with named inputs (no client JS). Submitting navigates to the
 * same /c/{slug} URL with the new querystring; the server re-renders the
 * grid against the parsed query. Toggle-style filters render as inline
 * checkboxes; the GI / tier / shipTo / price values come back through
 * `parseCategoryQuery` 1:1.
 *
 * Why a GET form, not client-side filtering? Three reasons:
 *   1. State lives in the URL → every filter combo is shareable + cacheable.
 *   2. Back button works exactly as expected.
 *   3. No client bundle for what is fundamentally a server query.
 *
 * The "Clear all" link uses the canonical empty href so a user can always
 * escape an over-filtered state without typing the URL by hand.
 */
export function CategoryFilters({
  categorySlug,
  query,
  resultCount,
  clearAllHref,
}: {
  categorySlug: string;
  query: CategoryQuery;
  resultCount: number;
  clearAllHref: string;
}) {
  const action = `/c/${categorySlug}`;
  const isFiltered =
    query.giOnly ||
    query.priceMinInr !== null ||
    query.priceMaxInr !== null ||
    query.tiers.length > 0 ||
    query.shipTo !== null ||
    query.orderMode !== null ||
    query.sort !== "recent";

  return (
    <form action={action} method="get" className="text-body-sm text-ink">
      <header className="border-mist mb-5 flex items-baseline justify-between border-b pb-3">
        <h2 className="font-serif text-h3">Refine</h2>
        <span className="text-caption text-stone">{resultCount} pieces</span>
      </header>

      <section className="mb-6">
        <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Sort</p>
        <SortLinks categorySlug={categorySlug} query={query} />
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
        {/* Radio group — mutually exclusive. "Any" clears the param (empty
            value drops through parseCategoryQuery to null). "Single order"
            hides wholesale-only listings; "Bulk quote" shows only listings
            that take an RFQ. */}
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
        {/* Tier multi-select serialises as a comma-separated `tier` value via
            a single hidden input; checkboxes drive what we send. */}
        <TierCheckboxes selected={query.tiers} />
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

      {/* sort goes through a hidden input — clicked sort link reloads with sort
          set, but if the buyer changes another filter via the form we want to
          preserve their existing sort choice. */}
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

function SortLinks({ categorySlug, query }: { categorySlug: string; query: CategoryQuery }) {
  const options: Array<{ value: CategoryQuery["sort"]; label: string }> = [
    { value: "recent", label: "New arrivals" },
    { value: "price-asc", label: "Price · low to high" },
    { value: "price-desc", label: "Price · high to low" },
    { value: "ers", label: "Best Export Readiness" },
  ];
  return (
    <ul className="flex flex-col gap-1.5">
      {options.map((o) => {
        const active = query.sort === o.value;
        const href = buildCategoryHref(categorySlug, { ...query, sort: o.value, page: 1 });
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
    </ul>
  );
}

function TierCheckboxes({ selected }: { selected: CategoryQuery["tiers"] }) {
  // Each checkbox shares the same `tier` name; the browser sends the picked
  // ones as repeated `tier=verified&tier=trade`. Our parser also accepts
  // comma form (`tier=verified,trade`), which the browser uses when the form
  // is submitted with our hidden serialisation. To keep behaviour simple,
  // we emit one input per tier and let `parseCategoryQuery` accept either.
  return (
    <ul className="flex flex-col gap-1.5">
      {SELLER_TIERS.map((t) => {
        const checked = selected.includes(t);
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
              <span className="capitalize">{tierLabel(t)}</span>
            </label>
          </li>
        );
      })}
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
