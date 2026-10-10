/**
 * POST /api/v1/cron/sample-nudges — Plan P5.C049.
 *
 * Hourly cron. Sweeps every delivered B2B sample order in the last
 * 30 days + fires the 7-day / 14-day conversion nudges per
 * `runSampleNudgeSweep`. Auth via the shared CRON_SECRET pattern.
 */

import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { runSampleNudgeSweep } from "@/lib/samples/conversion-nudge";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!authorised(req)) {
    log.warn({ path: "/api/v1/cron/sample-nudges" }, "cron call rejected: bad auth");
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  try {
    const result = await runSampleNudgeSweep();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    captureException(err, { tags: { area: "cron", job: "sample-nudges" } });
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
