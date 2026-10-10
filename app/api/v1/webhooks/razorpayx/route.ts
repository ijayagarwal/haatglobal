/**
 * POST /api/v1/webhooks/razorpayx — Build Spec §16.1, Plan P4.C025.
 *
 * RazorpayX POSTs here on payout state changes. The handler:
 *
 *   1. HMAC-verifies via the PayoutProvider (HMAC-SHA256 over raw
 *      body using RAZORPAYX_WEBHOOK_SECRET — same algorithm as the
 *      payments-side webhook).
 *   2. Looks up the haat payouts row by providerPayoutId.
 *   3. Flips status idempotently:
 *        payout.processed → status='paid' + utr + settled_at
 *        payout.failed    → status='failed' + failure_reason
 *        payout.reversed  → status='reversed'; also untags the
 *                           consumed escrow_holds so the next batch
 *                           re-picks them up.
 *   4. Returns 200 on success, 401 on bad signature, 503 if the
 *      provider isn't razorpayx.
 *
 * Same idempotency contract as the payments webhooks: rerunning the
 * same delivery results in zero state churn.
 */

import { eq, inArray } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { escrowHolds, payouts } from "@/lib/db/schema";
import { getPayoutProvider } from "@/lib/integrations/payouts";
import { RazorpayXPayoutProvider } from "@/lib/integrations/payouts/razorpayx";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { failPayoutAndFreeHolds, notifySellerPaid } from "@/lib/payouts/batch";
import { generateFircForPayout } from "@/lib/payouts/firc";

export const dynamic = "force-dynamic";

const RAZORPAYX_SIGNATURE_HEADER = "x-razorpay-signature";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signatureHeader = req.headers.get(RAZORPAYX_SIGNATURE_HEADER);

  const provider = getPayoutProvider();
  if (!(provider instanceof RazorpayXPayoutProvider)) {
    log.warn({}, "razorpayx webhook hit but PAYOUT_PROVIDER is not razorpayx");
    return NextResponse.json({ error: "provider_inactive" }, { status: 503 });
  }

  const verification = await provider.webhookHandler({ rawBody, signatureHeader });
  if (!verification.ok) {
    log.warn({ reason: verification.reason }, "razorpayx webhook verification failed");
    return NextResponse.json({ error: verification.reason }, { status: 401 });
  }

  const { event } = verification;

  try {
    const [existing] = await db
      .select({
        id: payouts.id,
        status: payouts.status,
        holdIds: payouts.holdIds,
        sellerId: payouts.sellerId,
        amountInrMinor: payouts.amountInrMinor,
      })
      .from(payouts)
      .where(eq(payouts.providerPayoutId, event.providerPayoutId))
      .limit(1);

    if (!existing) {
      log.info(
        { providerPayoutId: event.providerPayoutId, type: event.type },
        "razorpayx webhook for unknown payout — acknowledged",
      );
      return NextResponse.json({ acknowledged: true, found: false });
    }

    if (event.type === "payout.processed" && existing.status !== "paid") {
      await db
        .update(payouts)
        .set({ status: "paid", utr: event.utr, settledAt: new Date() })
        .where(eq(payouts.id, existing.id));
      log.info({ payoutId: existing.id, utr: event.utr }, "razorpayx webhook → payout paid");
      void notifySellerPaid(existing.sellerId, existing.id, existing.amountInrMinor, event.utr);
      // Fire-and-forget FIRC generation (P4.C074). Non-fatal — a
      // failed PDF render doesn't unwind the paid flip; the next
      // download attempt regenerates.
      generateFircForPayout(existing.id).catch((err) => {
        captureException(err, {
          tags: { area: "payouts", action: "firc-on-paid" },
          extra: { payoutId: existing.id },
        });
      });
    } else if (event.type === "payout.failed" && existing.status !== "failed") {
      // Failed payouts give their holds back to the ready pool — left
      // attached, the seller's money would sit on a payout that will never
      // happen and no later run could pick it up.
      await failPayoutAndFreeHolds(existing.id, event.message);
      log.info(
        { payoutId: existing.id, reason: event.reason },
        "razorpayx webhook → payout failed; holds returned to ready",
      );
    } else if (event.type === "payout.reversed" && existing.status !== "reversed") {
      // Reversed: the bank bounced our payout. Flip the payout row +
      // release the consumed holds back to "unpaid" so the next batch
      // picks them up cleanly.
      await db.transaction(async (tx) => {
        await tx
          .update(payouts)
          .set({ status: "reversed", failureReason: event.message })
          .where(eq(payouts.id, existing.id));
        if (existing.holdIds.length > 0) {
          await tx
            .update(escrowHolds)
            .set({ payoutId: null })
            .where(inArray(escrowHolds.id, existing.holdIds));
        }
      });
      log.info({ payoutId: existing.id }, "razorpayx webhook → payout reversed + holds returned");
    }
    // else: status already at the target → idempotent no-op.

    return NextResponse.json({ acknowledged: true, payoutId: existing.id });
  } catch (err) {
    captureException(err, {
      tags: { area: "webhook", provider: "razorpayx" },
      extra: { providerPayoutId: event.providerPayoutId, type: event.type },
    });
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
