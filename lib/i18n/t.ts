/**
 * t() — translation lookup.
 *
 * Typed dot-path keys against the en bundle (autocomplete + compile-time
 * safety), {brace} interpolation, and a dev-time throw on missing keys so
 * typos surface immediately. English-only today; getBundle(locale) gains more
 * bundles in Phase 1.5/2.
 *
 *   t("common.bringThisHome")                       → "Bring this home"
 *   t("seller.onboarding.stepOf", {current:3,total:5}) → "Step 3 of 5"
 */

import { type Bundle, en } from "./bundles/en";
import { DEFAULT_LOCALE, type Locale } from "./config";

// All dot-paths to string leaves in the bundle.
type LeafPaths<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string
    ? `${Prefix}${K}`
    : T[K] extends Record<string, unknown>
      ? LeafPaths<T[K], `${Prefix}${K}.`>
      : never;
}[keyof T & string];

export type TKey = LeafPaths<Bundle>;
export type TVars = Record<string, string | number>;

const BUNDLES: Partial<Record<Locale, Bundle>> = { en };

function resolve(bundle: Bundle, key: string): string | undefined {
  let node: unknown = bundle;
  for (const part of key.split(".")) {
    if (node && typeof node === "object" && part in node) {
      node = (node as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof node === "string" ? node : undefined;
}

function interpolate(template: string, vars?: TVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

/**
 * Translate a key. `locale` defaults to en; unknown locales fall back to en.
 */
export function t(key: TKey, vars?: TVars, locale: Locale = DEFAULT_LOCALE): string {
  const bundle = BUNDLES[locale] ?? en;
  const value = resolve(bundle, key) ?? resolve(en, key);

  if (value === undefined) {
    if (process.env.NODE_ENV !== "production") {
      throw new Error(`[i18n] Missing translation key: "${key}"`);
    }
    return key; // graceful in prod
  }
  return interpolate(value, vars);
}
