/**
 * i18n configuration.
 *
 * English-only at MVP. The locale list + phase tags document the roadmap and
 * let the picker (P1.C062) render disabled future options. Resource bundles
 * for non-en locales land with their phase; until then t() always uses en.
 *
 * Build Spec §17.3 / Design System §14.
 */

export const LOCALES = {
  en: { label: "English", dir: "ltr", phase: "MVP", enabled: true },
  hi: { label: "हिन्दी", dir: "ltr", phase: "1.5", enabled: false },
  ar: { label: "العربية", dir: "rtl", phase: "2", enabled: false },
  fr: { label: "Français", dir: "ltr", phase: "2", enabled: false },
  de: { label: "Deutsch", dir: "ltr", phase: "2", enabled: false },
  es: { label: "Español", dir: "ltr", phase: "2", enabled: false },
} as const;

export type Locale = keyof typeof LOCALES;

export const DEFAULT_LOCALE: Locale = "en";

export const ENABLED_LOCALES = (Object.keys(LOCALES) as Locale[]).filter((l) => LOCALES[l].enabled);

/**
 * Currency → preferred formatting locale. INR uses en-IN (lakh/crore grouping:
 * ₹4,20,000). Western currencies use their canonical locale so symbols and
 * grouping render correctly regardless of the UI language.
 */
export const CURRENCY_LOCALE: Record<string, string> = {
  INR: "en-IN",
  USD: "en-US",
  EUR: "de-DE",
  GBP: "en-GB",
  AED: "ar-AE",
  CAD: "en-CA",
  AUD: "en-AU",
  SGD: "en-SG",
};

export const SUPPORTED_CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "AED",
  "CAD",
  "AUD",
  "SGD",
  "INR",
] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];
