import Link from "next/link";
import {
  type BrowseFilters as Filters,
  MOQ_CAPS,
  ORDER_MODES,
  type PriceCurrency,
  priceBands,
  SELLER_TIERS,
} from "@/lib/buyer/browse-query";
import type { OriginOption } from "@/lib/buyer/browse-sql";
import { t } from "@/lib/i18n/t";
import { FilterForm } from "./FilterForm";
import { orderModeLabel, priceBandLabel, tierLabel } from "./labels";

export type SortOption = { value: string; label: string; href: string };

const legend = "text-label text-stone mb-2 uppercase tracking-[1.5px]";
const choice = "hover:text-ink flex cursor-pointer items-start gap-2";
const control = "border-mist bg-paper text-body-sm w-full rounded-xs border px-2 py-1.5";

/**
 * The buyer filter panel — shared by the category page and search, so the
 * vocabulary (lib/buyer/browse-query.ts) reads the same everywhere.
 *
 * Server-rendered: every value comes from the URL. <FilterForm /> adds the
 * client-side navigation; links (sort, price bands) carry the rest of the
 * filters with them.
 */
export function BrowseFilters({
  action,
  hidden,
  filters,
  sort,
  defaultSort,
  sortOptions,
  resultCount,
  clearAllHref,
  displayCurrency,
  origins,
  hrefFor,
}: {
  action: string;
  /** Page context to carry through a submit (q on search, sub on a category). */
  hidden: Record<string, string>;
  filters: Filters;
  sort: string;
  defaultSort: string;
  sortOptions: SortOption[];
  resultCount: number;
  clearAllHref: string;
  /** The buyer's currency — price bands and inputs are in it. */
  displayCurrency: PriceCurrency;
  /** "Made in" states that have pieces in this scope. */
  origins: OriginOption[];
  /** Href for these filters with a patch applied (page resets to 1). */
  hrefFor: (patch: Partial<Filters>) => string;
}) {
  const priceInDisplay = filters.priceCurrency === displayCurrency;
  const bulkish = filters.orderMode === "bulk" || filters.orderMode === "wholesale";
  const isFiltered =
    filters.giOnly ||
    filters.priceMin !== null ||
    filters.priceMax !== null ||
    filters.tiers.length > 0 ||
    filters.shipTo !== null ||
    filters.orderMode !== null ||
    filters.availability !== null ||
    filters.origin !== null ||
    sort !== defaultSort;
  const originOptions =
    filters.origin && !origins.some((o) => o.slug === filters.origin)
      ? [...origins, { slug: filters.origin, name: filters.origin, count: 0 }]
      : origins;

  return (
    <FilterForm
      action={action}
      defaultSort={defaultSort}
      updatingLabel={t("browse.updating")}
      className="text-body-sm text-ink"
    >
      <header className="border-mist mb-5 flex items-baseline justify-between border-b pb-3">
        <h2 className="font-serif text-h3">{t("browse.refine")}</h2>
        <span className="text-caption text-stone">
          {resultCount === 1 ? t("browse.onePiece") : t("browse.pieces", { count: resultCount })}
        </span>
      </header>

      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <input type="hidden" name="sort" value={sort} />
      {/* Filters with no control in the panel ride along unchanged (old
          links; removable from the chips above the grid). */}
      {filters.shipTo && <input type="hidden" name="shipTo" value={filters.shipTo} />}
      {filters.tiers.includes("new") && <input type="hidden" name="tier" value="new" />}

      <section className="mb-6">
        <p className={legend}>{t("browse.sort")}</p>
        <ul className="flex flex-col gap-1.5">
          {sortOptions.map((o) => {
            const active = o.value === sort;
            return (
              <li key={o.value}>
                <Link
                  href={o.href}
                  scroll={false}
                  aria-current={active ? "true" : undefined}
                  className={
                    active
                      ? "text-ink underline underline-offset-4"
                      : "text-stone hover:text-ink underline-offset-4 hover:underline"
                  }
                >
                  {o.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <fieldset className="mb-6">
        <legend className={legend}>{t("browse.buying")}</legend>
        <ul className="flex flex-col gap-2">
          <li>
            <label className={choice}>
              <input
                type="radio"
                name="order"
                value=""
                defaultChecked={filters.orderMode === null}
                className="accent-ink mt-0.5 h-4 w-4"
              />
              <span>{t("browse.buyingAny")}</span>
            </label>
          </li>
          {ORDER_MODES.map((mode) => (
            <li key={mode}>
              <label className={choice}>
                <input
                  type="radio"
                  name="order"
                  value={mode}
                  defaultChecked={filters.orderMode === mode}
                  className="accent-ink mt-0.5 h-4 w-4"
                />
                <span>
                  {orderModeLabel(mode)}
                  <span className="text-caption text-stone block">{orderModeHint(mode)}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {/* A cap on the maker's minimum order. Choosing one implies bulk
            buying (lib/buyer/browse-query.ts), so it's always offered. */}
        <label className="mt-3 block">
          <span className="text-caption text-stone mb-1 block">{t("browse.moq")}</span>
          <select
            name="moq"
            defaultValue={bulkish ? String(filters.moqMax ?? "") : ""}
            className={control}
          >
            <option value="">{t("browse.moqAny")}</option>
            {MOQ_CAPS.map((n) => (
              <option key={n} value={n}>
                {t("browse.moqUnits", { count: n })}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      <fieldset className="mb-6">
        <legend className={legend}>{t("browse.availability")}</legend>
        <ul className="flex flex-col gap-1.5">
          {(
            [
              ["", t("browse.availabilityAny")],
              ["ready", t("browse.availabilityReady")],
              ["made-to-order", t("browse.availabilityMadeToOrder")],
            ] as const
          ).map(([value, label]) => (
            <li key={value || "any"}>
              <label className={choice}>
                <input
                  type="radio"
                  name="avail"
                  value={value}
                  defaultChecked={(filters.availability ?? "") === value}
                  className="accent-ink mt-0.5 h-4 w-4"
                />
                <span>{label}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <fieldset className="mb-6">
        <legend className={legend}>
          {t("browse.price")} ({displayCurrency})
        </legend>
        <ul className="mb-3 flex flex-wrap gap-1.5">
          {priceBands(displayCurrency).map(([min, max]) => {
            const active = priceInDisplay && filters.priceMin === min && filters.priceMax === max;
            return (
              <li key={`${min}-${max}`}>
                <Link
                  href={hrefFor(
                    active
                      ? { priceMin: null, priceMax: null }
                      : { priceMin: min, priceMax: max, priceCurrency: displayCurrency },
                  )}
                  scroll={false}
                  aria-current={active ? "true" : undefined}
                  className={`rounded-pill text-caption inline-block border px-2.5 py-1 transition-colors ${
                    active
                      ? "border-ink bg-ink text-paper"
                      : "border-mist text-stone hover:border-ink hover:text-ink"
                  }`}
                >
                  {priceBandLabel(min, max, displayCurrency)}
                </Link>
              </li>
            );
          })}
        </ul>
        <input type="hidden" name="pcur" value={displayCurrency} />
        <div className="flex items-center gap-2">
          <input
            type="number"
            name="pmin"
            inputMode="numeric"
            min={0}
            aria-label={`${t("browse.priceMin")} (${displayCurrency})`}
            placeholder={t("browse.priceMin")}
            defaultValue={priceInDisplay ? (filters.priceMin ?? "") : ""}
            className={control}
          />
          <span className="text-stone" aria-hidden>
            –
          </span>
          <input
            type="number"
            name="pmax"
            inputMode="numeric"
            min={0}
            aria-label={`${t("browse.priceMax")} (${displayCurrency})`}
            placeholder={t("browse.priceMax")}
            defaultValue={priceInDisplay ? (filters.priceMax ?? "") : ""}
            className={control}
          />
        </div>
      </fieldset>

      {originOptions.length > 0 && (
        <fieldset className="mb-6">
          <legend className={legend}>{t("browse.madeIn")}</legend>
          <select name="from" defaultValue={filters.origin ?? ""} className={control}>
            <option value="">{t("browse.madeInAny")}</option>
            {originOptions.map((o) => (
              <option key={o.slug} value={o.slug}>
                {o.count > 0 ? `${o.name} (${o.count})` : o.name}
              </option>
            ))}
          </select>
        </fieldset>
      )}

      <fieldset className="mb-6">
        <legend className={legend}>{t("browse.trust")}</legend>
        <ul className="flex flex-col gap-1.5">
          <li>
            <label className={choice}>
              <input
                type="checkbox"
                name="gi"
                value="1"
                defaultChecked={filters.giOnly}
                className="accent-ink mt-0.5 h-4 w-4"
              />
              <span>{t("browse.gi")}</span>
            </label>
          </li>
          {SELLER_TIERS.filter((tier) => tier !== "new").map((tier) => (
            <li key={tier}>
              <label className={choice}>
                <input
                  type="checkbox"
                  name="tier"
                  value={tier}
                  defaultChecked={filters.tiers.includes(tier)}
                  className="accent-ink mt-0.5 h-4 w-4"
                />
                <span>{tierLabel(tier)}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="border-mist mt-6 flex items-center gap-3 border-t pt-4">
        <button
          type="submit"
          className="bg-ink text-paper hover:bg-ink/90 rounded-xs px-4 py-2 text-body-sm font-medium"
        >
          {t("browse.apply")}
        </button>
        {isFiltered && (
          <Link
            href={clearAllHref}
            scroll={false}
            className="text-stone hover:text-ink text-body-sm underline-offset-4 hover:underline"
          >
            {t("browse.clearAll")}
          </Link>
        )}
      </div>
    </FilterForm>
  );
}

function orderModeHint(mode: (typeof ORDER_MODES)[number]): string {
  switch (mode) {
    case "simple":
      return t("browse.buyingSimpleHint");
    case "bulk":
      return t("browse.buyingBulkHint");
    case "wholesale":
      return t("browse.buyingWholesaleHint");
  }
}
