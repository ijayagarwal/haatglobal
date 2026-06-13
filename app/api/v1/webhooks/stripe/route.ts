/**
 * POST /api/v1/webhooks/stripe — Build Spec §16.1, Plan P4.C009.
 *
 * Stripe POSTs here on payment intent state changes. The three
 * guarantees mirror the Razorpay handler:
 *
 *   1. Verify the Stripe-Signature header via HMAC-SHA256 over
 *      `${timestamp}.${rawBody}` with STRIPE_WEBHOOK_SECRET. The
 *      provider's parser also rejects stale timestamps (>5 min) as
 *      replay defence.
 *
 *   2. Idempotent on PaymentIntent id (== our paymentIntentId). The
 *      same event can arrive multiple times during Stripe's retries;
 *      we look up by intent id + only flip status when it would
 *      actually change.
 *
 *   3. 200 on success, 401 on bad signature, 503 on misconfigured
 *      provider. Anything ≥ 4xx triggers re-delivery — we never
 *      absorb a stale or spoofed event.
 *
 * Raw body via req.text() rather than req.json() — HMAC must be over
 * the exact bytes Stripe signed; the framework parser would normalise.
 */

import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { orders } from "@/lib/db/schema";
import { getPaymentProvider } from "@/lib/integrations/payment";
import { StripeProvider } from "@/lib/integrations/payment/stripe";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

export const dynamic = "force-dynamic";

const STRIPE_SIGNATURE_HEADER = "stripe-signature";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signatureHeader = req.headers.get(STRIPE_SIGNATURE_HEADER);

  const provider = getPaymentProvider("stripe");
  if (!(provider instanceof StripeProvider)) {
    log.warn({}, "stripe webhook hit but Stripe credentials are not configured");
    return NextResponse.json({ error: "provider_inactive" }, { status: 503 });
  }

  const verification = await provider.webhookHandler({ rawBody, signatureHeader });
  if (!verification.ok) {
    log.warn(
      { reason: verification.reason, hasSignature: signatureHeader !== null },
      "stripe webhook verification failed",
    );
    // Stale ↔ 400 (won't help to retry); bad_signature / malformed ↔ 401
    // for re-delivery into the Failed tab in Stripe's dashboard.
    const status = verification.reason === "stale" ? 400 : 401;
    return NextResponse.json({ error: verification.reason }, { status });
  }

  const { event } = verification;

  try {
    const [existing] = await db
      .select({ id: orders.id, orderNumber: orders.orderNumber, status: orders.status })
      .from(orders)
      .where(eq(orders.paymentIntentId, event.intentId))
      .limit(1);

    if (!existing) {
      // Webhook landed before createOrder. Acknowledge so Stripe stops
      // retrying; the client confirmation already booked the order
      // path. P4 reconciliation will persist orphans for replay.
      log.info(
        { intentId: event.intentId, type: event.type },
        "stripe webhook for unknown payment_intent_id — order not booked yet",
      );
      return NextResponse.json({ acknowledged: true, booked: false }, { status: 200 });
    }

    if (event.type === "payment_intent.succeeded" && existing.status === "pending") {
      await db.update(orders).set({ status: "paid" }).where(eq(orders.id, existing.id));
      log.info({ orderNumber: existing.orderNumber }, "stripe webhook → order paid");
    } else if (event.type !== "payment_intent.succeeded") {
      log.info(
        { orderNumber: existing.orderNumber, type: event.type, currentStatus: existing.status },
        "stripe webhook → non-succeeded event acknowledged; no state change",
      );
    }
    // else: already paid (duplicate delivery) — silent no-op.

    return NextResponse.json({ acknowledged: true, orderNumber: existing.orderNumber });
  } catch (err) {
    captureException(err, {
      tags: { area: "webhook", provider: "stripe" },
      extra: { intentId: event.intentId, type: event.type },
    });
    // 500 → Stripe retries with exponential backoff, which is what we
    // want when our DB hiccups.
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
