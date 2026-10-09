/**
 * RazorpayProvider — Build Spec §8.2 / §15, Plan P4.C001-005.
 *
 * Wires Razorpay International (test mode + live) behind the same
 * PaymentProvider interface MockPaymentProvider implements. The seam
 * lets /checkout, /orders, escrow, and payouts code stay shape-stable;
 * activating Razorpay is `PAYMENT_PROVIDER=razorpay` in env.
 *
 * Razorpay's lifecycle is hosted-checkout shaped, not Stripe-shaped:
 *
 *   server:  createIntent → Razorpay Orders API → returns order_id
 *   client:  opens Razorpay Checkout widget with order_id
 *            user pays inside the widget
 *            widget returns { razorpay_payment_id, razorpay_order_id,
 *                             razorpay_signature } on success
 *   server:  verifyCheckoutSignature → HMAC-SHA256 over
 *            "order_id|payment_id" with KEY_SECRET — must equal the
 *            signature the widget returned.
 *   server:  webhookHandler (async, separately) → HMAC-SHA256 over the
 *            raw body with WEBHOOK_SECRET — definitive event-of-record.
 *
 * Why `confirmIntent` throws here: the PaymentProvider interface
 * exposes a server-side confirm path (the mock + Stripe use it). For
 * Razorpay the confirmation happens in the browser via their hosted
 * UI, so a server-side confirm is structurally wrong — calling it is
 * a bug in the caller. We throw with a pointer to the right path
 * (`verifyCheckoutSignature`) rather than silently no-op.
 *
 * Amounts: Razorpay's Orders API takes amount in the currency's smallest
 * unit (paise for INR, cents for USD/EUR, etc.) — exactly the minor
 * units the haat landed-cost engine already produces. No conversion.
 *
 * No new package: we use the global `fetch` + Node's `crypto`. The
 * official `razorpay` npm package is a thin Express-flavoured wrapper
 * that doesn't add safety we need and pulls in extra deps.
 */

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type {
  ConfirmIntentInput,
  ConfirmIntentResult,
  CreateIntentInput,
  PaymentIntent,
  PaymentProvider,
  RefundIntentInput,
  RefundIntentResult,
  RetrievedPayment,
  WebhookVerification,
} from "./types";

// ---------------------------------------------------------------------------
// Razorpay API surface (only the shapes we touch)
// ---------------------------------------------------------------------------

const RAZORPAY_BASE_URL = "https://api.razorpay.com";

type RazorpayOrder = {
  id: string;
  entity: "order";
  amount: number;
  /** Captured so far, minor units. Equals `amount` once status is "paid". */
  amount_paid?: number;
  currency: string;
  receipt: string | null;
  status: "created" | "attempted" | "paid";
  notes?: Record<string, string>;
};

type RazorpayWebhookEvent = {
  entity: "event";
  account_id: string;
  event: string; // e.g. "payment.captured"
  contains: string[];
  payload: {
    payment?: {
      entity: { id: string; order_id: string; amount: number; currency: string; status: string };
    };
    refund?: {
      entity: { id: string; payment_id: string; amount: number; status: string };
    };
  };
  created_at: number;
};

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export class RazorpayProvider implements PaymentProvider {
  readonly name = "razorpay" as const;

  constructor(
    private readonly opts: {
      keyId: string;
      keySecret: string;
      webhookSecret: string;
      fetchImpl?: typeof fetch;
    },
  ) {}

  async createIntent(input: CreateIntentInput): Promise<PaymentIntent> {
    // receipt is a free-form bookkeeping id Razorpay echoes back in
    // every event tied to this order. We use it to correlate webhook
    // hits with our internal order rows even before payment_intent_id
    // is persisted. 40 chars max per Razorpay docs.
    const receipt = `haat_${randomUUID().replace(/-/g, "").slice(0, 32)}`;

    const body = razorpayOrderRequestBody({
      amountMinor: input.amountMinor,
      currency: input.currency,
      receipt,
      notes: input.metadata,
    });

    const f = this.opts.fetchImpl ?? fetch;
    const res = await f(`${RAZORPAY_BASE_URL}/v1/orders`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: basicAuth(this.opts.keyId, this.opts.keySecret),
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Razorpay Orders API rejected the request (${res.status}): ${text || res.statusText}`,
      );
    }

    const order = (await res.json()) as RazorpayOrder;

    // We surface Razorpay's order_id as our intentId — that's the
    // identifier the hosted Checkout widget needs to open with, and
    // the same id Razorpay echoes back in every related webhook. The
    // clientSecret slot carries the receipt so the verification step
    // can correlate without a DB round-trip.
    return {
      intentId: order.id,
      clientSecret: receipt,
      amountMinor: order.amount,
      currency: input.currency,
      status: "requires_payment_method",
    };
  }

  async confirmIntent(_input: ConfirmIntentInput): Promise<ConfirmIntentResult> {
    // Razorpay confirms in the browser via Checkout. The server side
    // verifies the signature returned by the widget. Calling
    // confirmIntent on this provider is a structural bug — route the
    // caller to verifyCheckoutSignature instead.
    throw new Error(
      "RazorpayProvider.confirmIntent is not supported — Razorpay confirms client-side via hosted Checkout. Use verifyCheckoutSignature() with the widget's response.",
    );
  }

  /**
   * The order as Razorpay records it. `status: "paid"` (with amount_paid)
   * is Razorpay's own statement that the money was captured — the widget
   * signature only proves *a* payment happened against this order id, and
   * the order id's amount was whatever the creating call asked for.
   */
  async retrievePayment(intentId: string): Promise<RetrievedPayment> {
    const f = this.opts.fetchImpl ?? fetch;
    const res = await f(`${RAZORPAY_BASE_URL}/v1/orders/${encodeURIComponent(intentId)}`, {
      method: "GET",
      headers: { authorization: basicAuth(this.opts.keyId, this.opts.keySecret) },
    });
    if (!res.ok) {
      if (res.status === 404 || res.status === 400) {
        return { ok: false, reason: "not_found", message: "Razorpay has no such order." };
      }
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        reason: "provider_error",
        message: `Razorpay order lookup failed (${res.status}): ${text || res.statusText}`,
      };
    }
    return mapRazorpayOrderToPayment((await res.json()) as RazorpayOrder);
  }

  async refundIntent(input: RefundIntentInput): Promise<RefundIntentResult> {
    // Razorpay refunds against payment_id, not order_id (intentId).
    // We resolve the payment_id by listing payments on the order, then
    // post the refund. Two API hops but no extra schema column.
    const f = this.opts.fetchImpl ?? fetch;
    const authHeader = basicAuth(this.opts.keyId, this.opts.keySecret);

    const listRes = await f(`${RAZORPAY_BASE_URL}/v1/orders/${input.intentId}/payments`, {
      method: "GET",
      headers: { authorization: authHeader },
    });
    if (!listRes.ok) {
      if (listRes.status === 404) {
        return { ok: false, reason: "not_found", message: "Razorpay order not found." };
      }
      const text = await listRes.text().catch(() => "");
      return {
        ok: false,
        reason: "provider_error",
        message: `Razorpay refund lookup failed (${listRes.status}): ${text || listRes.statusText}`,
      };
    }
    const list = (await listRes.json()) as { items: Array<{ id: string; status: string }> };
    const captured = list.items.find((p) => p.status === "captured");
    if (!captured) {
      return {
        ok: false,
        reason: "not_found",
        message: "No captured payment found for this Razorpay order.",
      };
    }

    const refundRes = await f(`${RAZORPAY_BASE_URL}/v1/payments/${captured.id}/refund`, {
      method: "POST",
      headers: { authorization: authHeader, "content-type": "application/json" },
      // amount is optional — omit for full refund; pass minor units
      // (same as the rest of the haat money pipeline).
      body: JSON.stringify(
        input.amountMinor !== undefined
          ? { amount: input.amountMinor, notes: { reason: input.reason ?? "other" } }
          : { notes: { reason: input.reason ?? "other" } },
      ),
    });
    if (!refundRes.ok) {
      const text = await refundRes.text().catch(() => "");
      // Razorpay returns 400 with "BAD_REQUEST_ERROR" when the payment
      // is already fully refunded. The text body contains the reason.
      if (refundRes.status === 400 && text.includes("already")) {
        return { ok: false, reason: "already_refunded", message: text };
      }
      return {
        ok: false,
        reason: "provider_error",
        message: `Razorpay refund failed (${refundRes.status}): ${text || refundRes.statusText}`,
      };
    }
    const refund = (await refundRes.json()) as { id: string; amount: number };
    return { ok: true, refundId: refund.id, refundedMinor: refund.amount };
  }

  async webhookHandler(input: {
    rawBody: string;
    signatureHeader: string | null;
  }): Promise<WebhookVerification> {
    if (!input.rawBody) return { ok: false, reason: "malformed" };
    if (!input.signatureHeader) return { ok: false, reason: "bad_signature" };

    const expected = createHmac("sha256", this.opts.webhookSecret)
      .update(input.rawBody)
      .digest("hex");
    if (!safeStringEqual(expected, input.signatureHeader)) {
      return { ok: false, reason: "bad_signature" };
    }

    let parsed: RazorpayWebhookEvent;
    try {
      parsed = JSON.parse(input.rawBody) as RazorpayWebhookEvent;
    } catch {
      return { ok: false, reason: "malformed" };
    }
    if (parsed.entity !== "event") return { ok: false, reason: "malformed" };

    const mapped = mapRazorpayEvent(parsed);
    if (!mapped) return { ok: false, reason: "malformed" };
    return { ok: true, event: mapped };
  }

  /**
   * Verify the signature the Razorpay Checkout widget returns on the
   * client after a successful payment. Razorpay signs the concatenation
   * `order_id|payment_id` with HMAC-SHA256 + the account's key secret —
   * the result must equal the `razorpay_signature` the widget hands back.
   *
   * This is the canonical client-flow confirmation. The webhook event
   * arrives separately + asynchronously and is the durable event-of-
   * record; the client signature lets the buyer's UI advance to the
   * order confirmation page without waiting on the webhook to land.
   */
  verifyCheckoutSignature(input: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): boolean {
    const expected = createHmac("sha256", this.opts.keySecret)
      .update(`${input.razorpayOrderId}|${input.razorpayPaymentId}`)
      .digest("hex");
    return safeStringEqual(expected, input.razorpaySignature);
  }
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

/** Build the JSON body the Razorpay Orders API expects. */
export function razorpayOrderRequestBody(input: {
  amountMinor: number;
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
}): {
  amount: number;
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
  payment_capture?: 1;
} {
  return {
    amount: input.amountMinor,
    currency: input.currency,
    receipt: input.receipt,
    notes: input.notes,
    // payment_capture: 1 → auto-capture on success. The alternative
    // ("authorize then capture later") is for marketplaces that confirm
    // out-of-band; haat captures up-front because escrow holds the
    // amount on our side, not at the PSP.
    payment_capture: 1,
  };
}

/**
 * Translate a Razorpay event into the canonical PaymentEvent shape the
 * /api/v1/webhooks/razorpay route handler relays into order/escrow jobs.
 */
export function mapRazorpayEvent(event: RazorpayWebhookEvent): {
  type: "payment_intent.succeeded" | "payment_intent.payment_failed" | "payment_intent.canceled";
  intentId: string;
  amountMinor: number;
  currency: import("@/lib/fx/types").Currency;
  metadata?: Record<string, string>;
} | null {
  if (event.event === "payment.captured") {
    const p = event.payload.payment?.entity;
    if (!p) return null;
    return {
      type: "payment_intent.succeeded",
      intentId: p.order_id,
      amountMinor: p.amount,
      currency: p.currency as import("@/lib/fx/types").Currency,
      metadata: { razorpay_payment_id: p.id },
    };
  }
  if (event.event === "payment.failed") {
    const p = event.payload.payment?.entity;
    if (!p) return null;
    return {
      type: "payment_intent.payment_failed",
      intentId: p.order_id,
      amountMinor: p.amount,
      currency: p.currency as import("@/lib/fx/types").Currency,
      metadata: { razorpay_payment_id: p.id },
    };
  }
  // refund.processed lands in P4.C056-060 when the refund path wires
  // through the same webhook. For now we acknowledge but don't map.
  return null;
}

/** Razorpay order → the provider-neutral RetrievedPayment shape. */
export function mapRazorpayOrderToPayment(order: {
  status: string;
  amount: number;
  amount_paid?: number;
  currency: string;
}): RetrievedPayment {
  const captured = order.amount_paid ?? (order.status === "paid" ? order.amount : 0);
  return {
    ok: true,
    paid: order.status === "paid" && captured > 0,
    amountMinor: captured,
    currency: order.currency.toUpperCase(),
    status: order.status,
  };
}

/**
 * Constant-time string compare. Falls back to a length-mismatch reject
 * before timingSafeEqual so we never throw on different lengths.
 */
export function safeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function basicAuth(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
}

// Construction helper (createRazorpayProviderFromEnv) lives in
// razorpay-env.ts so this file stays free of @/lib/env imports — unit
// tests can pull the class + pure helpers without dragging the
// server-only env validator into the test runtime (CLAUDE.md HARD RULE).
