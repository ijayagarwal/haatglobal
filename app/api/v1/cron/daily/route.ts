/**
 * GET|POST /api/v1/cron/daily — every scheduled job, once a day, in order.
 *
 * WHY ONE ROUTE
 * -------------
 * The individual cron routes existed but nothing ever called them: there was
 * no vercel.json, and Vercel Cron issues GET while every route only answered
 * POST. So escrow never released on its own and no payout ever ran. Vercel's
 * Hobby plan also allows just two crons, each at most daily — a schedule of
 * eight (some hourly) would fail the deploy outright. One daily entry point
 * works on every plan; the per-job routes remain for manual runs and for a
 * Pro plan that wants finer schedules.
 *
 * ORDER MATTERS
 *   1. escrow release        — delivered + window elapsed → ready to pay
 *   2. payouts               — pays ready balances (RazorpayX), or counts
 *                              who's waiting for a manual transfer
 *   3. catalogue repricing   — list prices consistent with the margin
 *   4. operational sweeps    — pack reminders, tier demotions, digests…
 * Each job runs in its own try/catch: one failing job is reported and the
 * rest still run.
 *
 * Auth: `Authorization: Bearer ${CRON_SECRET}` — Vercel Cron attaches it
 * automatically when CRON_SECRET is set. Production without the secret
 * refuses every call.
 */

import { type NextRequest, NextResponse } from "next/server";
import { approvePendingForReleasedHolds } from "@/lib/ambassadors/lifecycle";
import { env } from "@/lib/env";
import { releaseEligibleHolds } from "@/lib/escrow/release";
import { log } from "@/lib/log";
import { runNotificationDigestSweep } from "@/lib/notifications/digest";
import { captureException } from "@/lib/observability/capture";
import { runPayoutBatch } from "@/lib/payouts/batch";
import { repriceCatalogue } from "@/lib/pricing/reprice";
import { runSampleNudgeSweep } from "@/lib/samples/conversion-nudge";
import { runTierDemoteSweep } from "@/lib/seller/tier-demote-cron";
import { currentMarkupBps } from "@/lib/settings";
import { runPackEscalations, runPackReminders } from "@/lib/shipments/pack-reminders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type JobResult = { job: string; ok: boolean; ms: number; result?: unknown; error?: string };

async function run(job: string, fn: () => Promise<unknown>): Promise<JobResult> {
  const started = Date.now();
  try {
    const result = await fn();
    return { job, ok: true, ms: Date.now() - started, result };
  } catch (err) {
    captureException(err, { tags: { area: "cron", job } });
    return {
      job,
      ok: false,
      ms: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function handle(req: NextRequest) {
  if (!authorised(req)) {
    log.warn({ path: "/api/v1/cron/daily" }, "cron call rejected: bad auth");
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  const results: JobResult[] = [];
  results.push(
    await run("escrow-release", async () => {
      const released = await releaseEligibleHolds();
      // Safety net: approve any ambassador earning whose seller hold is
      // already released but whose approval hook was missed.
      const approved = await approvePendingForReleasedHolds();
      return { released: released.length, earningsApproved: approved };
    }),
  );
  results.push(await run("payouts", () => runPayoutBatch()));
  results.push(await run("reprice", async () => repriceCatalogue(await currentMarkupBps())));
  results.push(
    await run("pack-reminders", async () => ({
      reminders: await runPackReminders(),
      escalations: await runPackEscalations(),
    })),
  );
  results.push(await run("tier-demote", () => runTierDemoteSweep()));
  results.push(await run("notification-digest", () => runNotificationDigestSweep()));
  results.push(await run("sample-nudges", () => runSampleNudgeSweep()));

  const failed = results.filter((r) => !r.ok).map((r) => r.job);
  log.info({ results }, "daily cron complete");
  return NextResponse.json({ ok: failed.length === 0, failed, results });
}

export const GET = handle;
export const POST = handle;

function authorised(req: NextRequest): boolean {
  const secret = env.CRON_SECRET;
  if (!secret) return env.NODE_ENV !== "production";
  const header = req.headers.get("authorization");
  if (!header) return false;
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  return header === expected;
}
