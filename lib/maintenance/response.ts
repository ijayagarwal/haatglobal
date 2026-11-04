/**
 * Turns a maintenance decision (rules.ts) into the proxy's response.
 *
 * Every response here is Cache-Control: no-store, so neither Vercel's edge
 * cache nor a browser keeps a 503 or a Set-Cookie redirect after the window
 * closes.
 */

import { NextResponse } from "next/server";
import { MAINTENANCE_COPY, maintenancePageHtml } from "./page";
import {
  MAINTENANCE_BYPASS_COOKIE,
  MAINTENANCE_BYPASS_COOKIE_MAX_AGE_SECONDS,
  MAINTENANCE_RETRY_AFTER_SECONDS,
  type MaintenanceDecision,
} from "./rules";

// The page loads nothing, so its policy can allow nothing but its own
// inline <style>.
const PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export type MaintenanceResponseOptions = {
  /** Secure cookie flag: true in production (HTTPS). */
  secureCookie: boolean;
  /** Shown on the page as the address to write to. */
  contactEmail?: string;
};

/** null → let the request through; otherwise return this response as is. */
export function maintenanceResponse(
  decision: MaintenanceDecision,
  opts: MaintenanceResponseOptions,
): NextResponse | null {
  if (decision.action === "pass") return null;

  if (decision.action === "grant") {
    const res = NextResponse.redirect(decision.location, 307);
    res.headers.set("Cache-Control", "no-store");
    res.cookies.set(MAINTENANCE_BYPASS_COOKIE, decision.cookieValue, {
      httpOnly: true,
      secure: opts.secureCookie,
      sameSite: "lax",
      path: "/",
      maxAge: MAINTENANCE_BYPASS_COOKIE_MAX_AGE_SECONDS,
    });
    return res;
  }

  const headers = {
    "Retry-After": String(MAINTENANCE_RETRY_AFTER_SECONDS),
    "Cache-Control": "no-store",
  };

  if (decision.format === "json") {
    return NextResponse.json(
      {
        ok: false,
        error: "maintenance",
        message: MAINTENANCE_COPY.apiMessage,
        retryAfterSeconds: MAINTENANCE_RETRY_AFTER_SECONDS,
      },
      { status: 503, headers },
    );
  }

  return new NextResponse(maintenancePageHtml({ contactEmail: opts.contactEmail }), {
    status: 503,
    headers: {
      ...headers,
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": PAGE_CSP,
    },
  });
}
