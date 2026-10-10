/**
 * POST /api/v1/cron/lifecycle-nudges — Plan P6.C078 + C079.
 *
 * Daily cron that walks users whose signup landed exactly 3 or
 * 7 days ago (inclusive day window) and fires the lifecycle
 * touch via sendLifecycleNudgeEmail. Idempotency at the send
 * layer (`lifecycle-{audience}-{stage}:{userId}`) makes the
 * cron safe to over-fire.
 *
 * Audience split:
 *   • users.type === 'buyer'     → buyer day3 + day7
 *   • users.type === 'seller'    → seller day3 + day7
 *   • users.type === 'b2b_buyer' → buyer copy (treated as buyer)
 *   • Other types skipped (admin / support / field_rep)
 *
 * Auth: same Authorization: Bearer ${CRON_SECRET} contract as
 * the other /api/v1/cron/* routes.
 */

import { and, gte, isNull, lt, sql } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { sendLifecycleNudgeEmail } from "@/lib/email/senders";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { isInSequenceWindow } from "@/lib/sequences/eligibility";

const DAY_MS = 24 * 60 * 60 * 1000;

function authorised(req: NextRequest): boolean {
  const secret = env.CRON_SECRET;
  if (!secret) return env.NODE_ENV !== "production";
  const header = req.headers.get("authorization");
  if (!header) return false;
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  return header === expected;
}

export async function POST(req: NextRequest) {
  if (!authorised(req)) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();

  // Eligible windows: anyone whose createdAt sits in [now - 8d, now - 3d).
  // The pure eligibility check narrows further (3.0-4.0 days for day3,
  // 7.0-8.0 days for day7) so the SQL pre-filter just needs to be a
  // superset.
  const earliest = new Date(now.getTime() - 9 * DAY_MS);
  const latest = new Date(now.getTime() - 3 * DAY_MS);

  const eligible = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      type: users.type,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(
      and(
        gte(users.createdAt, earliest),
        lt(users.createdAt, latest),
        isNull(users.deletedAt),
        sql`${users.type} IN ('buyer', 'seller', 'b2b_buyer')`,
      ),
    );

  let sent = 0;
  let errored = 0;
  for (const u of eligible) {
    if (!u.email) continue;
    const audience: "buyer" | "seller" = u.type === "seller" ? "seller" : "buyer";
    const stages = (["day3", "day7"] as const).filter((s) =>
      isInSequenceWindow(u.createdAt, s, now),
    );
    for (const stage of stages) {
      try {
        await sendLifecycleNudgeEmail({
          to: u.email,
          audience,
          stage,
          name: u.name ?? null,
          userId: u.id,
        });
        sent += 1;
      } catch (err) {
        errored += 1;
        captureException(err, {
          area: "ops",
          action: "lifecycle_nudge",
          userId: u.id,
          stage,
          audience,
        });
      }
    }
  }

  log.info({ scanned: eligible.length, sent, errored }, "lifecycle nudges cron complete");
  return NextResponse.json({ ok: true, scanned: eligible.length, sent, errored });
}

// Vercel Cron calls with GET; manual runs and external schedulers use POST.
export const GET = POST;
