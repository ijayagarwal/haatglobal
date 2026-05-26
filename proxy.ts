/**
 * Root proxy — Next 16's file convention for what used to be `middleware.ts`.
 * Runs on every matched request, edge runtime.
 *
 *  1. Refresh the Supabase auth session (token rotation) — keeps a logged-in
 *     buyer/seller signed in without forcing a re-login when the access token
 *     expires.
 *  2. Persist the detected country as a cookie on the first request, so
 *     resolveCurrency() doesn't hit the geo headers every render.
 *
 * Skips static assets, internal Next paths, and the dev-only email preview
 * route to avoid useless work.
 *
 * App-level rate limiting (Redis-backed) lands in P4.C082 — for now Supabase
 * Auth's own throttles cover the brute-force surface.
 */

import type { NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/lib/auth/supabase-middleware";

const COUNTRY_COOKIE = "haat_country";
const ONE_YEAR = 60 * 60 * 24 * 365;

function detectCountryFromHeaders(req: NextRequest): string | null {
  const raw =
    req.headers.get("x-vercel-ip-country") ??
    req.headers.get("cf-ipcountry") ??
    req.headers.get("x-country") ??
    null;
  if (!raw || raw === "XX") return null;
  return raw.toUpperCase();
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  // 1) Session refresh — writes refreshed Supabase cookies onto the response.
  const response = await updateSession(request);

  // 2) Persist country once (skip if cookie already present).
  if (!request.cookies.get(COUNTRY_COOKIE)) {
    const country = detectCountryFromHeaders(request);
    if (country) {
      response.cookies.set(COUNTRY_COOKIE, country, {
        maxAge: ONE_YEAR,
        sameSite: "lax",
        path: "/",
      });
    }
  }

  return response;
}

export const config = {
  matcher: [
    // Match everything EXCEPT static assets, Next internals, dev preview routes,
    // and the public icons/manifest — those don't need session refresh.
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|robots.txt|opengraph-image|icon.svg|api/dev).*)",
  ],
};
