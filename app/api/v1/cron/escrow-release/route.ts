/**
 * POST /api/v1/cron/escrow-release — Plan P4.C018.
 *
 * Hourly cron entry point. Reads escrow_holds where status='held' AND
 * release_at <= now and flips them to 'released'. Returns the released
 * count + per-currency totals; the payout job (P4.C021-025) consumes
 * the per-currency totals to schedule per-seller batches.
 *
 * Auth: every cron POST must carry `Authorization: Bearer ${CRON_SECRET}`.
 * Vercel Cron injects this automatically when configured via vercel.json;
 * external schedulers (Supabase Edge, GitHub Actions) read the env var
 * and pass the same header. In dev (NODE_ENV=development) the secret
 * is optional so local curl debugging works without setup. In prod a
 * missing or mismatched header returns 401 — accidental unauthenticated
 * triggers can't drain the escrow queue.
 *
 * Idempotency: the underlying release function is a single SQL UPDATE
 * with WHERE status='held' — repeat invocations within the same
 * minute find zero matches because the first one flipped them out.
 */

import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { releaseEligibleHolds, summariseTotalsByCurrency } from "@/lib/escrow/release";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!authorised(req)) {
    log.warn({ path: "/api/v1/cron/escrow-release" }, "cron call rejected: bad auth");
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  try {
    const released = await releaseEligibleHolds();
    const totalsByCurrency = summariseTotalsByCurrency(released);
    return NextResponse.json({
      ok: true,
      released: released.length,
      totalsByCurrency,
    });
  } catch (err) {
    captureException(err, { tags: { area: "cron", job: "escrow-release" } });
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}

/**
 * Auth helper exposed for testing. `Authorization: Bearer {CRON_SECRET}`
 * is the Vercel Cron contract. In dev with no CRON_SECRET set, any call
 * is allowed so local debugging works without a key. In prod the
 * secret MUST be set + matched.
 */
function authorised(req: NextRequest): boolean {
  const secret = env.CRON_SECRET;
  if (!secret) {
    // Dev convenience — no secret in env means cron is unguarded.
    // Production deploys are expected to set CRON_SECRET; the absence
    // there is a misconfiguration that should be caught at boot, but
    // the env validator doesn't fail without it (it's optional) so we
    // add this prod-time hard reject as a backstop.
    return env.NODE_ENV !== "production";
  }
  const header = req.headers.get("authorization");
  if (!header) return false;
  const expected = `Bearer ${secret}`;
  // Length-safe compare; not constant-time because the secret length
  // isn't itself a secret, but no length-mismatch throw.
  if (header.length !== expected.length) return false;
  return header === expected;
}

// Vercel Cron calls with GET; manual runs and external schedulers use POST.
export const GET = POST;
