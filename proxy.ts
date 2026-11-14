/**
 * Root proxy — Next 16's file convention for what used to be `middleware.ts`.
 * Runs on every matched request, edge runtime.
 *
 *  M. Maintenance window (MAINTENANCE_MODE, lib/maintenance) — checked before
 *     anything else; when on, every matched request gets a 503 unless it is
 *     exempt or carries the operator's bypass cookie. Off → skipped entirely.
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

import { type NextRequest, NextResponse } from "next/server";
import {
  AMBASSADOR_COOKIE,
  AMBASSADOR_COOKIE_MAX_AGE_SECONDS,
  AMBASSADOR_PARAM,
  ambassadorCodeFromResaleCode,
  encodeAttributionCookie,
  isValidAmbassadorCode,
} from "@/lib/ambassadors/rules";
import { updateSession } from "@/lib/auth/supabase-middleware";
import { isLiveCategory } from "@/lib/categories/live";
import { env } from "@/lib/env";
import { countryForIp, DEFAULT_GEOIP_DB_PATH } from "@/lib/geo/ip-country";
import { countryFromHeaders } from "@/lib/geo/request-country";
import { maintenanceResponse } from "@/lib/maintenance/response";
import { decideMaintenance, MAINTENANCE_BYPASS_COOKIE } from "@/lib/maintenance/rules";
import {
  REFERRAL_COOKIE,
  REFERRAL_COOKIE_MAX_AGE_SECONDS,
  REFERRAL_PARAM,
} from "@/lib/offers/referral-config";

const COUNTRY_COOKIE = "haat_country";
const ONE_YEAR = 60 * 60 * 24 * 365;

function detectCountryFromHeaders(req: NextRequest): string | null {
  // CDN header when present, else the GeoIP database (lib/geo/request-country).
  return countryFromHeaders(req.headers, (ip) =>
    countryForIp(ip, env.GEOIP_DB_PATH ?? DEFAULT_GEOIP_DB_PATH),
  );
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  // M) Maintenance window (ADR-014 cutover). FIRST, so no page, Server Action,
  //    webhook or cron reaches the database while it is being copied. The
  //    matcher below covers all of them (only GET-only metadata/static routes
  //    and the production-404 /api/dev are excluded).
  if (env.MAINTENANCE_MODE) {
    const decision = await decideMaintenance({
      enabled: true,
      bypassToken: env.MAINTENANCE_BYPASS_TOKEN,
      method: request.method,
      url: new URL(request.url),
      bypassCookie: request.cookies.get(MAINTENANCE_BYPASS_COOKIE)?.value,
    });
    const held = maintenanceResponse(decision, {
      secureCookie: env.NODE_ENV === "production",
      contactEmail: env.EMAIL_REPLY_TO,
    });
    if (held) return held;
  }

  // 0) Not-yet-live category pages aren't browsable — bounce to /c (the demand
  //    vote section). This has to live at the edge: a server-component
  //    redirect() on `/c/[slug]` renders a 200 shell on this deployment instead
  //    of issuing a real 307, so the page-level guard can't be trusted alone.
  //    `/c` itself and the static `/c/more-crafts` route are left untouched.
  const catMatch = request.nextUrl.pathname.match(/^\/c\/([^/]+)\/?$/);
  if (catMatch) {
    const slug = decodeURIComponent(catMatch[1]);
    if (slug !== "more-crafts" && !isLiveCategory(slug)) {
      return NextResponse.redirect(new URL("/c#vote", request.url));
    }
  }

  // 1) Session refresh — writes refreshed Supabase cookies onto the response.
  //    AUTH_PROVIDER=haat (ADR-014): Better Auth needs no edge refresh (its
  //    session rolls forward inside Server Actions / Route Handlers), and
  //    there may be no Supabase project to talk to — pass straight through.
  const response =
    env.AUTH_PROVIDER === "haat" ? NextResponse.next({ request }) : await updateSession(request);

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

  // 3) Capture a referral code off any landing URL (?ref=CODE).
  //    It has to be caught here because the invited friend usually browses
  //    for a while before signing up, and the param is long gone by then.
  //    First invite wins: overwriting would let a later link steal an
  //    attribution the first sharer earned.
  const ref = request.nextUrl.searchParams.get(REFERRAL_PARAM);
  if (ref && !request.cookies.get(REFERRAL_COOKIE)) {
    const clean = ref.trim().toUpperCase().slice(0, 32);
    if (/^[A-Z0-9_-]+$/.test(clean)) {
      response.cookies.set(REFERRAL_COOKIE, clean, {
        maxAge: REFERRAL_COOKIE_MAX_AGE_SECONDS,
        sameSite: "lax",
        path: "/",
      });
    }
  }

  // 4) Ambassador attribution (lib/ambassadors/rules.ts). Two ways in:
  //    `?amb=CODE` on any page, or a resale page `/r/CODE-XXXX` whose code
  //    embeds the ambassador's. Unlike the buyer invite above, LAST click
  //    wins — the affiliate norm: credit goes to whoever sent the buyer most
  //    recently. The code is only shape-checked here (no DB at the edge);
  //    createOrder verifies the ambassador is real, active, not the buyer,
  //    and that the click is inside the configured window.
  const ambParam = request.nextUrl.searchParams.get(AMBASSADOR_PARAM)?.trim().toUpperCase();
  const resaleMatch = request.nextUrl.pathname.match(/^\/r\/([^/]+)\/?$/);
  const ambCode =
    ambParam && isValidAmbassadorCode(ambParam)
      ? ambParam
      : resaleMatch
        ? ambassadorCodeFromResaleCode(decodeURIComponent(resaleMatch[1]))
        : null;
  if (ambCode) {
    response.cookies.set(AMBASSADOR_COOKIE, encodeAttributionCookie(ambCode), {
      maxAge: AMBASSADOR_COOKIE_MAX_AGE_SECONDS,
      sameSite: "lax",
      path: "/",
      httpOnly: true,
    });
  }

  return response;
}

export const config = {
  matcher: [
    // Match everything EXCEPT static assets, Next internals, dev preview routes,
    // and the public icons/manifest — those don't need session refresh. Files
    // with a static extension (public/ images, fonts, feeds, llms.txt) skip
    // the proxy too: running it for every asset was pure CPU spend.
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|robots.txt|opengraph-image|icon.svg|api/dev|[^?]*\\.(?:png|jpe?g|gif|webp|avif|svg|ico|mp4|webm|woff2?|ttf|txt|xml)$).*)",
  ],
};
