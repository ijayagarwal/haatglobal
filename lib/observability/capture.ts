/**
 * Error / event capture seam — Build Spec §11.2, Plan P4.C086.
 *
 * Today: structured-log to lib/log + in-memory breadcrumb ring.
 * Tomorrow (when SENTRY_DSN is set): delegate to @sentry/nextjs by
 * swapping this file's implementation. Every non-trivial catch /
 * error boundary calls captureException() — the seams are already
 * in place across the codebase, so flipping to real Sentry is a
 * one-file change with zero call-site churn.
 *
 * Sourcemaps: `next.config.js` already enables `productionBrowserSourceMaps`
 * for the prod build; the Sentry CLI upload step lives in the
 * deployment runbook (BACKLOG — adds a release tag + uploads the
 * source maps so stack traces resolve to TS line numbers). Locally
 * we don't need them — the `.map` files sit alongside the JS bundle.
 *
 * Breadcrumbs: a small in-memory ring buffer (last 32) per request
 * lifecycle. Each `captureException` pulls the current trail in so
 * the post-mortem reads as "buyer did A, then B, then BOOM" — much
 * easier to debug than a bare stack.
 */

import { log } from "@/lib/log";

export type CaptureContext = Record<string, unknown>;

export type Breadcrumb = {
  /** ISO8601 stamp. */
  at: string;
  /** Free-form category — usually the area: "auth", "checkout", … */
  category: string;
  /** One-line description; safe to put in logs (no PII). */
  message: string;
  /** Sentry-style level. */
  level?: "info" | "warning" | "error";
  /** Optional structured payload (also PII-safe). */
  data?: Record<string, unknown>;
};

const MAX_BREADCRUMBS = 32;
// Per-process ring buffer. Real Sentry has per-request scopes via
// async-context — we emulate it lightly here. Good enough for the
// MVP swap-in story; when @sentry/nextjs takes over, this module
// delegates to Sentry.addBreadcrumb / Sentry.getCurrentScope.
const breadcrumbs: Breadcrumb[] = [];

export function addBreadcrumb(crumb: Omit<Breadcrumb, "at">): void {
  breadcrumbs.push({ at: new Date().toISOString(), ...crumb });
  if (breadcrumbs.length > MAX_BREADCRUMBS) {
    breadcrumbs.shift();
  }
}

export function recentBreadcrumbs(): Breadcrumb[] {
  return breadcrumbs.slice();
}

export function _clearBreadcrumbsForTests(): void {
  breadcrumbs.length = 0;
}

export function captureException(error: unknown, context: CaptureContext = {}): void {
  const err = error instanceof Error ? error : new Error(String(error));
  log.error(
    {
      name: err.name,
      message: err.message,
      stack: err.stack,
      breadcrumbs: breadcrumbs.slice(),
      ...context,
    },
    "captured exception",
  );
}

export function captureMessage(message: string, context: CaptureContext = {}): void {
  log.warn({ ...context }, message);
}
