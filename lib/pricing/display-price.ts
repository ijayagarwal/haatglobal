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

/**
 * A "shipping from" figure in the buyer's currency. The amount comes from
 * the live rate card for their destination (lib/pricing/shipping-from.ts) —
 * there is deliberately no constant here any more: the old one promised
 * ₹250 when no international destination started below ₹700.
 */
export function formatShippingFrom(currency: Currency, amountInrMinor: number): string {
  return formatCurrency(convertInrMinor(amountInrMinor, currency, staticFxSnapshot()), currency, {
    fromMinor: true,
  });
}
