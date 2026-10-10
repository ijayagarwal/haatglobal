import type { Availability, OrderMode, PriceCurrency, SellerTier } from "@/lib/buyer/browse-query";
import { formatCurrency } from "@/lib/i18n/format";
import { t } from "@/lib/i18n/t";

export function orderModeLabel(mode: OrderMode): string {
  switch (mode) {
    case "simple":
      return t("browse.buyingSimple");
    case "bulk":
      return t("browse.buyingBulk");
    case "wholesale":
      return t("browse.buyingWholesale");
  }
}

export function availabilityLabel(a: Availability): string {
  return a === "ready" ? t("browse.availabilityReady") : t("browse.availabilityMadeToOrder");
}

export function tierLabel(tier: SellerTier): string {
  switch (tier) {
    case "verified":
      return t("browse.tierVerified");
    case "trade":
      return t("browse.tierTrade");
    case "new":
      return t("browse.tierNew");
  }
}

/** A whole-unit amount in the band's currency — "$25", "₹1,000". */
export function bandAmount(amount: number, currency: PriceCurrency): string {
  return formatCurrency(amount, currency, { hideDecimals: true });
}

export function priceBandLabel(
  min: number | null,
  max: number | null,
  currency: PriceCurrency,
): string {
  if (min === null && max !== null) {
    return t("browse.priceUnder", { max: bandAmount(max, currency) });
  }
  if (min !== null && max === null)
    return t("browse.priceOver", { min: bandAmount(min, currency) });
  return t("browse.priceBetween", {
    min: bandAmount(min ?? 0, currency),
    max: bandAmount(max ?? 0, currency),
  });
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string): string {
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}
