/**
 * Display-price helpers — the ONE formula for the buyer-facing list price.
 *
 * The product card, the product page headline, the mobile buy bar, the
 * JSON-LD offer, and the Merchant Center feed must all show the same
 * number: the seller's INR list price converted to the buyer's currency
 * at the static FX snapshot. Shipping, duties, and taxes are itemised on
 * top at checkout — never baked into the price a buyer compares.
 *
 * Pure + client-safe (no server-only imports) so cards and drawers can
 * share it.
 */

import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import type { Currency } from "@/lib/fx/types";
import { formatCurrency } from "@/lib/i18n/format";

/**
 * The advertised shipping floor, in INR paise: "Shipping at haat starts
 * from ₹250." Marketing constant — actual per-order shipping is quoted at
 * checkout by weight + destination.
 */
export const SHIPPING_FROM_INR_MINOR = 250_00;

/** The list price exactly as every surface must show it. */
export function formatListPrice(basePriceInrMinor: number, currency: Currency): string {
  return formatCurrency(
    convertInrMinor(basePriceInrMinor, currency, staticFxSnapshot()),
    currency,
    {
      fromMinor: true,
    },
  );
}

/** The ₹250 shipping floor in the buyer's currency (e.g. "₹250", "$2.65"). */
export function formatShippingFrom(currency: Currency): string {
  return formatCurrency(
    convertInrMinor(SHIPPING_FROM_INR_MINOR, currency, staticFxSnapshot()),
    currency,
    { fromMinor: true },
  );
}
