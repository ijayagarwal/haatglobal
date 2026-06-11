/**
 * Locale-correct formatting via the Intl APIs. NEVER hand-format money or
 * dates anywhere else — route through here (Build Spec §17.3).
 *
 * Money: INR uses en-IN (lakh/crore grouping → ₹4,20,000). Other currencies
 * use their canonical locale. Amounts are MAJOR units (rupees, dollars) by
 * default; pass fromMinor:true for cents/paise (orders store currency in
 * cents). Store UTC, format local for dates.
 */

import { CURRENCY_LOCALE } from "./config";

type MoneyOpts = {
  /** Amount is in minor units (cents/paise); divide by 100 before formatting. */
  fromMinor?: boolean;
  /** Override the formatting locale (defaults to the currency's canonical locale). */
  locale?: string;
  /**
   * Hide fraction digits (e.g. ₹4,200 vs ₹4,200.00).
   *
   * Default behaviour is currency-aware: INR always hides decimals (Indian
   * retail never quotes paise to a consumer — a price is ₹2,100, never
   * ₹2,100.00), every other currency shows 2 by default. Pass an explicit
   * boolean to override either way.
   */
  hideDecimals?: boolean;
};

export function formatCurrency(amount: number, currency: string, opts: MoneyOpts = {}): string {
  const value = opts.fromMinor ? amount / 100 : amount;
  const locale = opts.locale ?? CURRENCY_LOCALE[currency] ?? "en-US";
  // INR defaults to no decimals; explicit hideDecimals always wins.
  const hideDecimals = opts.hideDecimals ?? currency === "INR";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: hideDecimals ? 0 : 2,
    maximumFractionDigits: hideDecimals ? 0 : 2,
  }).format(value);
}

export function formatNumber(
  value: number,
  locale = "en-US",
  opts?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(locale, opts).format(value);
}

export function formatDate(
  date: Date | string | number,
  opts: Intl.DateTimeFormatOptions = { dateStyle: "medium" },
  locale = "en-US",
): string {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat(locale, opts).format(d);
}

export function formatDateRange(
  start: Date | string | number,
  end: Date | string | number,
  locale = "en-US",
): string {
  const s = start instanceof Date ? start : new Date(start);
  const e = end instanceof Date ? end : new Date(end);
  // Intl range formatting collapses shared parts (e.g. "18–25 May").
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).formatRange(s, e);
}

/** Compact relative time, e.g. "2 days ago", "in 3 hours". */
export function formatRelativeTime(date: Date | string | number, locale = "en-US"): string {
  const d = date instanceof Date ? date : new Date(date);
  const diffMs = d.getTime() - Date.now();
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const divisions: [number, Intl.RelativeTimeFormatUnit][] = [
    [60_000, "minute"],
    [3_600_000, "hour"],
    [86_400_000, "day"],
    [604_800_000, "week"],
    [2_629_800_000, "month"],
    [31_557_600_000, "year"],
  ];
  const absMs = Math.abs(diffMs);
  if (absMs < 60_000) return rtf.format(Math.round(diffMs / 1000), "second");
  for (let i = divisions.length - 1; i >= 0; i--) {
    const [ms, unit] = divisions[i];
    if (absMs >= ms) return rtf.format(Math.round(diffMs / ms), unit);
  }
  return rtf.format(0, "second");
}
