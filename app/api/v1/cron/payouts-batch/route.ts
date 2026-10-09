/**
 * POST /api/v1/cron/payouts-batch — Plan P4.C023.
 *
 * Daily cron entry point. Calls `runPayoutBatch()` which scans every
 * released-but-unpaid escrow hold, groups by seller, computes the INR
 * equivalent via current FX, and creates one payout per seller (above
 * the floor) through the active PayoutProvider.
 *
 * Auth: Bearer ${CRON_SECRET} on Authorization header — same scheme as
 * the escrow-release cron. Dev (no secret set) allows unauthenticated
 * calls so local curl debugging works; prod (NODE_ENV=production with
 * no secret) hard-rejects.
 */

import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { runPayoutBatch } from "@/lib/payouts/batch";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!authorised(req)) {
    log.warn({ path: "/api/v1/cron/payouts-batch" }, "cron call rejected: bad auth");
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  try {
    const summary = await runPayoutBatch();
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    captureException(err, { tags: { area: "cron", job: "payouts-batch" } });
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}

function authorised(req: NextRequest): boolean {
  const secret = env.CRON_SECRET;
  if (!secret) {
    return env.NODE_ENV !== "production";
  }
  const header = req.headers.get("authorization");
  if (!header) return false;
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  return header === expected;
}

// Vercel Cron calls with GET; manual runs and external schedulers use POST.
export const GET = POST;
