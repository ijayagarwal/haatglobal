/**
 * POST /api/v1/cron/notification-digest — Plan P5.C089.
 *
 * Hourly cron. Sweeps unread + un-emailed notifications older
 * than 24h and sends one digest email per recipient. Auth via the
 * shared CRON_SECRET pattern.
 */

import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { runNotificationDigestSweep } from "@/lib/notifications/digest";
import { captureException } from "@/lib/observability/capture";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!authorised(req)) {
    log.warn({ path: "/api/v1/cron/notification-digest" }, "cron call rejected: bad auth");
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  try {
    const result = await runNotificationDigestSweep();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    captureException(err, { tags: { area: "cron", job: "notification-digest" } });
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
