/**
 * Google Analytics 4 — client-side event helper.
 *
 * The GA script is loaded by <GoogleAnalytics /> (components/analytics).
 * Feature code calls gaEvent() for the commerce moments that matter —
 * add_to_cart, begin_checkout, purchase — using GA4's recommended event
 * names + the `items` array shape so GA's ecommerce reports populate.
 *
 * Safe no-op when GA isn't loaded (no measurement id, ad-blocker, SSR):
 * gaEvent simply returns. Never throws.
 */

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

export type GaItem = {
  item_id: string;
  item_name: string;
  item_category?: string;
  price?: number;
  quantity?: number;
};

type GaEventParams = Record<string, unknown> & {
  currency?: string;
  value?: number;
  items?: GaItem[];
};

export function gaEvent(name: string, params: GaEventParams = {}): void {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  window.gtag("event", name, params);
}
