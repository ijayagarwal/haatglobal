/**
 * POST /api/v1/cron/war-room-email — Plan P6.C072.
 *
 * Daily digest of yesterday's haat. Configured to run at 8am
 * IST (02:30 UTC) via Vercel Cron; the schedule is documented
 * in vercel.json (BACKLOG when Vercel project lands).
 *
 * Recipient list: WAR_ROOM_RECIPIENTS env, comma-separated.
 * Defaults to the founder email from siteInfo if unset so the
 * cron always has somewhere to send.
 *
 * Idempotency: sendWarRoomDigestEmail keys on (to, date) so a
 * cron retry within the same day is a no-op.
 *
 * Auth: same Authorization: Bearer ${CRON_SECRET} contract as
 * the rest of /api/v1/cron/*.
 */

import { type NextRequest, NextResponse } from "next/server";
import { buildWarRoomSnapshot } from "@/lib/admin/war-room";
import { sendWarRoomDigestEmail } from "@/lib/email/senders";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { siteInfo } from "@/lib/site-info";

function authorised(req: NextRequest): boolean {
  const secret = env.CRON_SECRET;
  if (!secret) return env.NODE_ENV !== "production";
  const header = req.headers.get("authorization");
  if (!header) return false;
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  return header === expected;
}

function recipientList(): string[] {
  const raw = process.env.WAR_ROOM_RECIPIENTS;
  if (!raw) return [siteInfo.email];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export async function POST(req: NextRequest) {
  if (!authorised(req)) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  // Yesterday in UTC — the digest summarises the previous full day.
  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  try {
    const snapshot = await buildWarRoomSnapshot(yesterday);
    const recipients = recipientList();

    let sent = 0;
    let errored = 0;
    for (const to of recipients) {
      try {
        await sendWarRoomDigestEmail({
          to,
          date: snapshot.date,
          metrics: snapshot.metrics,
          queues: snapshot.queues,
          disabledFlags: snapshot.disabledFlags,
        });
        sent += 1;
      } catch (err) {
        errored += 1;
        captureException(err, {
          area: "ops",
          action: "war_room_digest",
          recipient: to,
        });
      }
    }

    log.info(
      { sent, errored, recipients: recipients.length, date: snapshot.date },
      "war-room digest cron complete",
    );
    return NextResponse.json({ ok: true, sent, errored, date: snapshot.date });
  } catch (err) {
    captureException(err, { area: "ops", action: "war_room_digest_build" });
    return NextResponse.json({ ok: false, message: "Could not build digest." }, { status: 500 });
  }
}

// Vercel Cron calls with GET; manual runs and external schedulers use POST.
export const GET = POST;
