import { X } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { type BrowseFacet, type BrowseFilters, withoutFilter } from "@/lib/buyer/browse-query";
import { indianStateBySlug } from "@/lib/geo/india-states";
import { t } from "@/lib/i18n/t";
import {
  availabilityLabel,
  countryName,
  orderModeLabel,
  priceBandLabel,
  tierLabel,
} from "./labels";

/**
 * What's narrowing the results, one tap to undo each — above the grid, so
 * on a phone the buyer sees (and can loosen) the filters without opening
 * the drawer. Renders nothing when no filter is on.
 */
export function ActiveFilterChips({
  filters,
  hrefFor,
  clearAllHref,
}: {
  filters: BrowseFilters;
  /** Href for a full filter set (page resets to 1). */
  hrefFor: (filters: BrowseFilters) => string;
  clearAllHref: string;
}) {
  const chips: Array<{ facet: BrowseFacet; label: string }> = [];
  if (filters.orderMode) chips.push({ facet: "order", label: orderModeLabel(filters.orderMode) });
  if (filters.moqMax !== null) {
    chips.push({ facet: "moq", label: t("browse.moqChip", { count: filters.moqMax }) });
  }
  if (filters.availability) {
    chips.push({ facet: "avail", label: availabilityLabel(filters.availability) });
  }
  const origin = indianStateBySlug(filters.origin);
  if (origin) chips.push({ facet: "from", label: t("browse.madeInChip", { state: origin.name }) });
  if (filters.priceMin !== null || filters.priceMax !== null) {
    chips.push({
      facet: "price",
      label: priceBandLabel(filters.priceMin, filters.priceMax, filters.priceCurrency),
    });
  }
  if (filters.giOnly) chips.push({ facet: "gi", label: t("browse.giChip") });
  if (filters.tiers.length > 0) {
    chips.push({ facet: "tier", label: filters.tiers.map(tierLabel).join(", ") });
  }
  if (filters.shipTo) {
    chips.push({
      facet: "shipTo",
      label: t("browse.shipsToChip", { country: countryName(filters.shipTo) }),
    });
  }
  if (chips.length === 0) return null;

  return (
    <nav aria-label={t("browse.activeFilters")} className="mb-6 flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <Link
          key={c.facet}
          href={hrefFor(withoutFilter(filters, c.facet))}
          scroll={false}
          aria-label={t("browse.removeFilter", { label: c.label })}
          className="border-ink/30 text-ink hover:border-ink rounded-pill text-caption inline-flex items-center gap-1.5 border py-1 ps-3 pe-2 transition-colors"
        >
          {c.label}
          <X size={12} weight="bold" aria-hidden />
        </Link>
      ))}
      {chips.length > 1 && (
        <Link
          href={clearAllHref}
          scroll={false}
          className="text-caption text-stone hover:text-ink ms-1 underline-offset-4 hover:underline"
        >
          {t("browse.clearAll")}
        </Link>
      )}
    </nav>
  );
}
