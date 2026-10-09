/**
 * POST /api/v1/cron/pack-reminders — Plan P4.C044.
 *
 * Hourly cron entry point. Runs the 48h reminder pass first, then
 * the 72h escalation pass. Both are idempotent — the cron can fire
 * every 10 minutes without re-spamming sellers because the
 * pack_reminder_sent_at / pack_escalated_at latches stay set.
 *
 * Auth: shared CRON_SECRET pattern with /escrow-release + /payouts-batch.
 */

import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { runPackEscalations, runPackReminders } from "@/lib/shipments/pack-reminders";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!authorised(req)) {
    log.warn({ path: "/api/v1/cron/pack-reminders" }, "cron call rejected: bad auth");
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  try {
    const reminders = await runPackReminders();
    const escalations = await runPackEscalations();
    return NextResponse.json({ ok: true, reminders, escalations });
  } catch (err) {
    captureException(err, { tags: { area: "cron", job: "pack-reminders" } });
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
