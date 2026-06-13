/**
 * POST /api/v1/webhooks/paypal — Build Spec §16.1, Plan P4.C014.
 *
 * PayPal POSTs here on order/capture state changes. PayPal's webhook
 * signatures are cert-based (not HMAC) — verification calls PayPal's
 * /v1/notifications/verify-webhook-signature endpoint with our
 * webhook id + the inbound headers + the raw body. The provider's
 * webhookHandler handles all of that.
 *
 * The handler interface expects ONE signature header string; PayPal
 * sends five separate headers. We bundle them into a JSON object
 * here and pass the serialized form through — keeps the
 * PaymentProvider contract uniform without forcing every provider to
 * accept a header bag.
 *
 * Same idempotency + state-transition + 401-on-bad-signature pattern
 * as the Razorpay and Stripe handlers.
 */

import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { orders } from "@/lib/db/schema";
import { getPaymentProvider } from "@/lib/integrations/payment";
import { PayPalProvider } from "@/lib/integrations/payment/paypal";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

export const dynamic = "force-dynamic";

const PAYPAL_HEADER_KEYS = [
  "paypal-auth-algo",
  "paypal-cert-url",
  "paypal-transmission-id",
  "paypal-transmission-sig",
  "paypal-transmission-time",
] as const;

export async function POST(req: NextRequest) {
  const rawBody = await req.text();

  const provider = getPaymentProvider("paypal");
  if (!(provider instanceof PayPalProvider)) {
    log.warn({}, "paypal webhook hit but PayPal credentials are not configured");
    return NextResponse.json({ error: "provider_inactive" }, { status: 503 });
  }

  // Collect PayPal's five signature headers and pack them into a JSON
  // blob the provider's webhookHandler decodes. PayPal's case is
  // documented as case-insensitive; Next normalises headers to lower.
  const headerBag: Record<string, string> = {};
  for (const key of PAYPAL_HEADER_KEYS) {
    const value = req.headers.get(key);
    if (value) headerBag[key] = value;
  }
  const signatureHeader = JSON.stringify(headerBag);

  const verification = await provider.webhookHandler({ rawBody, signatureHeader });
  if (!verification.ok) {
    log.warn(
      { reason: verification.reason, hasHeaders: Object.keys(headerBag).length > 0 },
      "paypal webhook verification failed",
    );
    return NextResponse.json({ error: verification.reason }, { status: 401 });
  }

  const { event } = verification;

  try {
    const [existing] = await db
      .select({ id: orders.id, orderNumber: orders.orderNumber, status: orders.status })
      .from(orders)
      .where(eq(orders.paymentIntentId, event.intentId))
      .limit(1);

    if (!existing) {
      // Capture-COMPLETED webhook can land before the client-flow
      // capture's createOrder; same orphan reconciliation applies.
      log.info(
        { intentId: event.intentId, type: event.type },
        "paypal webhook for unknown payment_intent_id — order not booked yet",
      );
      return NextResponse.json({ acknowledged: true, booked: false }, { status: 200 });
    }

    if (event.type === "payment_intent.succeeded" && existing.status === "pending") {
      await db.update(orders).set({ status: "paid" }).where(eq(orders.id, existing.id));
      log.info({ orderNumber: existing.orderNumber }, "paypal webhook → order paid");
    } else if (event.type !== "payment_intent.succeeded") {
      log.info(
        { orderNumber: existing.orderNumber, type: event.type, currentStatus: existing.status },
        "paypal webhook → non-succeeded event acknowledged; no state change",
      );
    }
    // else: already paid (duplicate delivery) — silent idempotent no-op.

    return NextResponse.json({ acknowledged: true, orderNumber: existing.orderNumber });
  } catch (err) {
    captureException(err, {
      tags: { area: "webhook", provider: "paypal" },
      extra: { intentId: event.intentId, type: event.type },
    });
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
