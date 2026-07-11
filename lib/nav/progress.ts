/**
 * Route-progress signal.
 *
 * <RouteProgress /> starts its top bar automatically on same-origin anchor
 * clicks. Navigations it can't see — server-action form submits that end in
 * a redirect (e.g. "Open the manual editor" creates a draft, then redirects)
 * — call signalNavStart() to start the bar themselves. The bar finishes on
 * the resulting route change like any other navigation.
 */

export const NAV_START_EVENT = "haat:navstart";

export function signalNavStart(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(NAV_START_EVENT));
  }
}
