/**
 * GET /a/{CODE}[?to=/products/slug] — an ambassador's short link.
 *
 * Counts the click, sets the attribution cookie (last click wins — see
 * lib/ambassadors/rules.ts), and redirects to `to` (internal paths only) or
 * the homepage. An unknown code still redirects — a typo'd link should land
 * a buyer on haat, not on an error page — it just attributes nothing.
 */

import { type NextRequest, NextResponse } from "next/server";
import { recordAmbassadorClick } from "@/lib/ambassadors/clicks";
import {
  AMBASSADOR_COOKIE,
  AMBASSADOR_COOKIE_MAX_AGE_SECONDS,
  encodeAttributionCookie,
  isValidAmbassadorCode,
  safeInternalPath,
} from "@/lib/ambassadors/rules";
import { appUrl } from "@/lib/app-url";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = decodeURIComponent(raw).trim().toUpperCase();
  const to = safeInternalPath(req.nextUrl.searchParams.get("to"));
  // Public origin, never req.url (localhost behind the AWS host's proxy).
  const res = NextResponse.redirect(appUrl(to), 307);

  if (isValidAmbassadorCode(code)) {
    res.cookies.set(AMBASSADOR_COOKIE, encodeAttributionCookie(code), {
      maxAge: AMBASSADOR_COOKIE_MAX_AGE_SECONDS,
      sameSite: "lax",
      path: "/",
      httpOnly: true,
    });
    await recordAmbassadorClick({
      code,
      landingPath: to,
      country: req.headers.get("x-vercel-ip-country"),
    });
  }
  // Links are shared publicly; never let a crawler index the redirect.
  res.headers.set("x-robots-tag", "noindex");
  return res;
}
