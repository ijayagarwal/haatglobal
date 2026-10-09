/**
 * POST /api/v1/cron/tier-demote — Plan P5.C013.
 *
 * Hourly cron. Walks every seller whose 7-day demotion warning
 * window has elapsed + applies (or clears) the change per
 * `runTierDemoteSweep`. Auth via the shared CRON_SECRET pattern.
 */

import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { runTierDemoteSweep } from "@/lib/seller/tier-demote-cron";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!authorised(req)) {
    log.warn({ path: "/api/v1/cron/tier-demote" }, "cron call rejected: bad auth");
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  try {
    const result = await runTierDemoteSweep();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    captureException(err, { tags: { area: "cron", job: "tier-demote" } });
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}

function authorised(req: NextRequest): boolean {
  const secret = env.CRON_SECRET;
  if (!secret) return env.NODE_ENV !== "production";
  const header = req.headers.get("authorization");
  if (!header) return false;
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  return header === expected;
}

// Vercel Cron calls with GET; manual runs and external schedulers use POST.
export const GET = POST;
