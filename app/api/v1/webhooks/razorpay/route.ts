/**
 * POST /api/v1/webhooks/razorpay — Build Spec §16.1, Plan P4.C004.
 *
 * Razorpay POSTs here whenever a payment captures, fails, or refunds.
 * Three guarantees the handler must hold:
 *
 *   1. HMAC verify the body against RAZORPAY_WEBHOOK_SECRET. Anything
 *      that doesn't match returns 401. Razorpay's own retry logic will
 *      back off + alert via the dashboard, so we don't need to absorb
 *      bad requests.
 *
 *   2. Idempotent on Razorpay's order_id (== our paymentIntentId). The
 *      same event can arrive multiple times (Razorpay's retry policy)
 *      and we must not double-update the orders row. We look up the
 *      row by paymentIntentId and only flip status when it would
 *      actually change.
 *
 *   3. Always 200 on a successful verify, even when we don't know the
 *      event. Razorpay's docs are explicit: anything ≥ 4xx triggers
 *      re-delivery, which would spam us with events we can't act on.
 *      Unknown events return 200 with `{ acknowledged: true }`.
 *
 * Quality detail: the route reads the raw body via req.text() rather
 * than req.json(). HMAC must be computed over the exact bytes Razorpay
 * signed; Next.js's body parser would normalise whitespace + key order
 * (subtly invalidating the signature). Returning the raw string also
 * lets us replay events in tests against fixtures.
 *
 * What this does NOT do yet (later stretches):
 *   • Trigger escrow timers (P4.C016-020) — that's a separate cron path.
 *   • Send Shipped/Delivered emails (P4.C046-050) — those fire from
 *     logistics webhooks, not payment ones.
 *   • Handle refund.processed (P4.C056-060) — acknowledged but no-op.
 */

import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { orders } from "@/lib/db/schema";
import { getPaymentProvider } from "@/lib/integrations/payment";
import { RazorpayProvider } from "@/lib/integrations/payment/razorpay";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

export const dynamic = "force-dynamic";

const RAZORPAY_SIGNATURE_HEADER = "x-razorpay-signature";

export async function POST(req: NextRequest) {
  // Read the raw bytes verbatim so HMAC verification is byte-exact.
  // req.json() would re-serialize and silently break signatures.
  const rawBody = await req.text();
  const signatureHeader = req.headers.get(RAZORPAY_SIGNATURE_HEADER);

  // Sanity guard before we hit the provider: a misconfigured deployment
  // would route here even on PAYMENT_PROVIDER=mock. Returning 503
  // (rather than 401) makes the cause findable in logs without leaking
  // anything to a malicious caller.
  const provider = getPaymentProvider("razorpay");
  if (!(provider instanceof RazorpayProvider)) {
    log.warn({}, "razorpay webhook hit but Razorpay credentials are not configured");
    return NextResponse.json({ error: "provider_inactive" }, { status: 503 });
  }

  const verification = await provider.webhookHandler({ rawBody, signatureHeader });
  if (!verification.ok) {
    log.warn(
      { reason: verification.reason, hasSignature: signatureHeader !== null },
      "razorpay webhook verification failed",
    );
    // 401 on bad signature → Razorpay's retry queue moves it to the
    // "Failed" tab in their dashboard, which is exactly what we want
    // for spoofed or stale requests.
    return NextResponse.json({ error: verification.reason }, { status: 401 });
  }

  const { event } = verification;

  try {
    // Idempotent status flip. Read first, only write when changed.
    const [existing] = await db
      .select({ id: orders.id, orderNumber: orders.orderNumber, status: orders.status })
      .from(orders)
      .where(eq(orders.paymentIntentId, event.intentId))
      .limit(1);

    if (!existing) {
      // Event arrived before our createOrder transaction landed. This
      // is a real race when the buyer's network is slow and the
      // webhook lands first. We return 200 so Razorpay doesn't retry
      // indefinitely — the client signature verification (which fires
      // before this) will book the order shortly. A future P4
      // stretch can persist the event for later reconciliation.
      log.info(
        { intentId: event.intentId, type: event.type },
        "razorpay webhook for unknown payment_intent_id — order not booked yet",
      );
      return NextResponse.json({ acknowledged: true, booked: false }, { status: 200 });
    }

    if (event.type === "payment_intent.succeeded" && existing.status === "pending") {
      // pending → paid is the only valid transition this webhook
      // makes today. The orderStatusEnum doesn't have a
      // "payment_failed" — failed payments never create an order row
      // because the client-side flow doesn't call createOrder unless
      // verifyRazorpayPayment succeeds. So we log-only on failed +
      // canceled events, which are diagnostic rather than actionable
      // (until P4.C056-060 wires the refund path).
      await db.update(orders).set({ status: "paid" }).where(eq(orders.id, existing.id));
      log.info({ orderNumber: existing.orderNumber }, "razorpay webhook → order paid");
    } else if (event.type !== "payment_intent.succeeded") {
      log.info(
        { orderNumber: existing.orderNumber, type: event.type, currentStatus: existing.status },
        "razorpay webhook → non-succeeded event acknowledged; no state change",
      );
    }
    // else: already paid (duplicate webhook delivery) — silent no-op,
    // which is the desired idempotent behaviour.

    return NextResponse.json({ acknowledged: true, orderNumber: existing.orderNumber });
  } catch (err) {
    captureException(err, {
      tags: { area: "webhook", provider: "razorpay" },
      extra: { intentId: event.intentId, type: event.type },
    });
    // A 500 here triggers Razorpay's retry policy — the right thing
    // when our DB hiccups: the event will land again in seconds.
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
