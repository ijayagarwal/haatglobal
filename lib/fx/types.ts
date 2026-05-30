/**
 * FX (foreign-exchange) provider seam.
 *
 * INR is the base. Sellers list in rupees, so every rate is expressed as
 * "how many target-currency MINOR units per 1 INR MINOR unit" — i.e. how
 * many cents are in 1 paisa. That keeps the conversion math integer-clean:
 *   amountTargetMinor = round(amountInrMinor × rate)
 *
 * Real swap (ExchangeRate-API, Wise, openexchangerates) becomes a one-file
 * change in `lib/fx/index.ts` — the provider interface is intentionally
 * the same shape as the future API call.
 */

export const SUPPORTED_CURRENCIES = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "AED",
  "CAD",
  "AUD",
  "SGD",
] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

export type FxRateSnapshot = {
  base: "INR";
  ratesPerInrMinor: Record<Currency, number>;
  /** ISO8601 string — when the rate sheet was last refreshed. */
  refreshedAt: string;
  /** Where the rates ultimately came from. "mock" at MVP. */
  source: "mock" | "exchangerate-api" | "wise" | "openexchangerates";
};

export interface FxProvider {
  /** Returns the current rate sheet. Cached internally by the impl. */
  getRates(): Promise<FxRateSnapshot>;
}
