/**
 * Which currency a PayPal payment settles in. Pure, so the checkout client
 * and the server actions share one rule.
 *
 * PayPal only takes INR for domestic Indian payments, and never takes AED.
 * PayPal at haat is the gateway for deliveries outside India, so a shopper
 * whose display currency is one of those would get CURRENCY_NOT_SUPPORTED and
 * could never pay (seen 2026-11-14). Those payments settle in USD, the
 * currency haat's PayPal orders have always used; every currency PayPal
 * accepts is kept as-is.
 */

import type { Currency } from "@/lib/i18n/config";

const PAYPAL_ACCEPTS: ReadonlySet<Currency> = new Set<Currency>([
  "USD",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "SGD",
]);

export function paypalSettlementCurrency(display: Currency): Currency {
  return PAYPAL_ACCEPTS.has(display) ? display : "USD";
}
