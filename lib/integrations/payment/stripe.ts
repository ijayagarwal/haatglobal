/**
 * StripeProvider — Build Spec §8.2 / §15, Plan P4.C006-010.
 *
 * Wires Stripe (test mode + live) behind the same PaymentProvider
 * interface MockPaymentProvider and RazorpayProvider implement. The
 * three-provider seam holds: flipping PAYMENT_PROVIDER=stripe swaps
 * the /checkout payment surface end-to-end without touching downstream
 * order/escrow code.
 *
 * Stripe's lifecycle is PaymentIntent-shaped (the interface this whole
 * codebase was modelled after):
 *
 *   server:  createIntent  → POST /v1/payment_intents
 *                            returns { id: pi_…, client_secret: pi_…_secret_… }
 *   client:  mounts Stripe Elements (Payment Element) with client_secret
 *            user enters details → stripe.confirmPayment() drives 3DS,
 *            method validation, capture
 *   server:  webhookHandler — Stripe-Signature header HMAC-verifies the
 *            event; payment_intent.succeeded flips order to paid.
 *
 * Why confirmIntent throws here too: Stripe Elements does the
 * confirmation in the browser via the publishable key + client_secret.
 * A server-side confirm would bypass 3DS and wallet flows; calling it
 * is a structural bug in the caller, not a runtime concern. The error
 * routes the caller to the client-side flow.
 *
 * Amounts: Stripe's PaymentIntents API takes amount in the currency's
 * smallest unit (cents/pence) — exactly what the landed-cost engine
 * already produces. No conversion.
 *
 * No `stripe` npm package: we use form-encoded fetch + node:crypto for
 * signatures. The official package is convenient but pulls in a heavy
 * dependency tree we don't need for the four endpoints we touch
 * (PaymentIntents create + Webhook verify).
 */

import { createHmac, timingSafeEqual } from "node:crypto";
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
// Stripe API surface (only the shapes we touch)
// ---------------------------------------------------------------------------

const STRIPE_BASE_URL = "https://api.stripe.com";
const STRIPE_API_VERSION = "2025-09-30.clover"; // pinned for stability

type StripePaymentIntent = {
  id: string;
  object: "payment_intent";
  amount: number;
  /** Captured so far, minor units. */
  amount_received?: number;
  currency: string;
  client_secret: string;
  status:
    | "requires_payment_method"
    | "requires_confirmation"
    | "requires_action"
    | "processing"
    | "succeeded"
    | "canceled";
};

type StripeWebhookEvent = {
  id: string;
  object: "event";
  type: string; // e.g. "payment_intent.succeeded"
  data: {
    object: {
      id: string;
      amount?: number;
      currency?: string;
      [key: string]: unknown;
    };
  };
  created: number;
};

// Stripe rejects timestamps more than this many seconds old to defend
// against replay attacks. Same tolerance the official `stripe` SDK uses.
const WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS = 5 * 60;

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export class StripeProvider implements PaymentProvider {
  readonly name = "stripe" as const;

  constructor(
    private readonly opts: {
      secretKey: string;
      webhookSecret: string;
      /** Used only for replay-tolerance checks. Defaults to wall-clock. */
      now?: () => number;
      fetchImpl?: typeof fetch;
    },
  ) {}

  async createIntent(input: CreateIntentInput): Promise<PaymentIntent> {
    // Stripe's PaymentIntents endpoint is form-encoded, not JSON. The
    // payload uses `metadata[key]=value` for nested values.
    const body = stripePaymentIntentRequestBody({
      amountMinor: input.amountMinor,
      currency: input.currency,
      statementDescriptor: input.statementDescriptor,
      metadata: input.metadata,
    });

    const f = this.opts.fetchImpl ?? fetch;
    const res = await f(`${STRIPE_BASE_URL}/v1/payment_intents`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Bearer ${this.opts.secretKey}`,
        "stripe-version": STRIPE_API_VERSION,
      },
      body,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Stripe PaymentIntents API rejected the request (${res.status}): ${text || res.statusText}`,
      );
    }

    const intent = (await res.json()) as StripePaymentIntent;
    return {
      intentId: intent.id,
      clientSecret: intent.client_secret,
      amountMinor: intent.amount,
      currency: input.currency,
      status: "requires_payment_method",
    };
  }

  async confirmIntent(_input: ConfirmIntentInput): Promise<ConfirmIntentResult> {
    throw new Error(
      "StripeProvider.confirmIntent is not supported — Stripe confirms client-side via Stripe Elements. Use the webhook to react to payment_intent.succeeded events.",
    );
  }

  /** Stripe's own record of the PaymentIntent — only `succeeded` is money. */
  async retrievePayment(intentId: string): Promise<RetrievedPayment> {
    const f = this.opts.fetchImpl ?? fetch;
    const res = await f(`${STRIPE_BASE_URL}/v1/payment_intents/${encodeURIComponent(intentId)}`, {
      method: "GET",
      headers: {
        authorization: `Bearer ${this.opts.secretKey}`,
        "stripe-version": STRIPE_API_VERSION,
      },
    });
    if (!res.ok) {
      if (res.status === 404) {
        return { ok: false, reason: "not_found", message: "Stripe has no such PaymentIntent." };
      }
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        reason: "provider_error",
        message: `Stripe PaymentIntent lookup failed (${res.status}): ${text || res.statusText}`,
      };
    }
    const intent = (await res.json()) as StripePaymentIntent;
    return {
      ok: true,
      paid: intent.status === "succeeded",
      amountMinor: intent.amount_received ?? (intent.status === "succeeded" ? intent.amount : 0),
      currency: intent.currency.toUpperCase(),
      status: intent.status,
    };
  }

  async refundIntent(input: RefundIntentInput): Promise<RefundIntentResult> {
    const f = this.opts.fetchImpl ?? fetch;
    const params = new URLSearchParams();
    params.set("payment_intent", input.intentId);
    if (input.amountMinor !== undefined) params.set("amount", String(input.amountMinor));
    if (input.reason) {
      // Stripe expects one of: duplicate, fraudulent, requested_by_customer.
      // "other" falls back to requested_by_customer — Stripe accepts that
      // as the closest "ops-driven, not card-network-driven" reason.
      const reason = input.reason === "other" ? "requested_by_customer" : input.reason;
      params.set("reason", reason);
    }
    const res = await f(`${STRIPE_BASE_URL}/v1/refunds`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Bearer ${this.opts.secretKey}`,
        "stripe-version": STRIPE_API_VERSION,
      },
      body: params,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      if (res.status === 400 && text.includes("already")) {
        return { ok: false, reason: "already_refunded", message: text };
      }
      if (res.status === 404) {
        return { ok: false, reason: "not_found", message: "Stripe PaymentIntent not found." };
      }
      return {
        ok: false,
        reason: "provider_error",
        message: `Stripe refund failed (${res.status}): ${text || res.statusText}`,
      };
    }
    const refund = (await res.json()) as { id: string; amount: number };
    return { ok: true, refundId: refund.id, refundedMinor: refund.amount };
  }

  async webhookHandler(input: {
    rawBody: string;
    signatureHeader: string | null;
  }): Promise<WebhookVerification> {
    if (!input.rawBody) return { ok: false, reason: "malformed" };
    if (!input.signatureHeader) return { ok: false, reason: "bad_signature" };

    const verification = verifyStripeSignature({
      rawBody: input.rawBody,
      signatureHeader: input.signatureHeader,
      webhookSecret: this.opts.webhookSecret,
      now: this.opts.now ? this.opts.now() : Math.floor(Date.now() / 1000),
    });
    if (verification === "stale") return { ok: false, reason: "stale" };
    if (verification === "bad_signature") return { ok: false, reason: "bad_signature" };

    let parsed: StripeWebhookEvent;
    try {
      parsed = JSON.parse(input.rawBody) as StripeWebhookEvent;
    } catch {
      return { ok: false, reason: "malformed" };
    }
    if (parsed.object !== "event") return { ok: false, reason: "malformed" };

    const mapped = mapStripeEvent(parsed);
    if (!mapped) return { ok: false, reason: "malformed" };
    return { ok: true, event: mapped };
  }
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

/**
 * Build the form-encoded body Stripe's PaymentIntents API expects.
 * Returns a `URLSearchParams` (which `fetch` accepts as a BodyInit).
 *
 * `automatic_payment_methods[enabled]=true` lets Stripe pick the
 * methods the buyer's region + currency supports — including Apple Pay
 * and Google Pay surfaced via Payment Element. We don't have to gate
 * each method individually.
 */
export function stripePaymentIntentRequestBody(input: {
  amountMinor: number;
  currency: string;
  statementDescriptor?: string;
  metadata?: Record<string, string>;
}): URLSearchParams {
  const params = new URLSearchParams();
  params.set("amount", String(input.amountMinor));
  params.set("currency", input.currency.toLowerCase());
  params.set("automatic_payment_methods[enabled]", "true");
  if (input.statementDescriptor) {
    // Stripe enforces ≤22 chars; truncating here is honest and
    // avoids a 400 we can't recover from at runtime.
    params.set("statement_descriptor", input.statementDescriptor.slice(0, 22));
  }
  if (input.metadata) {
    for (const [key, value] of Object.entries(input.metadata)) {
      params.set(`metadata[${key}]`, value);
    }
  }
  return params;
}

/**
 * Parse Stripe's signature header.
 *
 * Format: `t={timestamp},v1={hex},v1={hex},…,v0={hex}` — Stripe may
 * emit multiple v1 signatures during key rotation. We accept any v1
 * signature that matches the expected HMAC; v0 is the legacy scheme
 * we ignore.
 */
export function parseStripeSignatureHeader(header: string): {
  timestamp: number | null;
  v1Signatures: string[];
} {
  let timestamp: number | null = null;
  const v1Signatures: string[] = [];
  for (const part of header.split(",")) {
    const [key, value] = part.split("=", 2);
    if (!key || value === undefined) continue;
    if (key === "t") {
      const parsed = Number.parseInt(value, 10);
      if (Number.isFinite(parsed)) timestamp = parsed;
    } else if (key === "v1") {
      v1Signatures.push(value);
    }
  }
  return { timestamp, v1Signatures };
}

/**
 * Verify a Stripe webhook signature.
 *
 * Returns "ok" when at least one v1 signature in the header matches
 * the HMAC over `${timestamp}.${rawBody}` with the webhook secret AND
 * the timestamp is within the replay tolerance.
 */
export function verifyStripeSignature(input: {
  rawBody: string;
  signatureHeader: string;
  webhookSecret: string;
  now: number;
}): "ok" | "bad_signature" | "stale" {
  const { timestamp, v1Signatures } = parseStripeSignatureHeader(input.signatureHeader);
  if (timestamp === null || v1Signatures.length === 0) return "bad_signature";
  if (Math.abs(input.now - timestamp) > WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS) return "stale";

  const expected = createHmac("sha256", input.webhookSecret)
    .update(`${timestamp}.${input.rawBody}`)
    .digest("hex");

  for (const sig of v1Signatures) {
    if (safeStringEqual(expected, sig)) return "ok";
  }
  return "bad_signature";
}

/**
 * Translate a Stripe event into the canonical PaymentEvent the route
 * handler relays into order/escrow jobs.
 */
export function mapStripeEvent(event: StripeWebhookEvent): {
  type: "payment_intent.succeeded" | "payment_intent.payment_failed" | "payment_intent.canceled";
  intentId: string;
  amountMinor: number;
  currency: import("@/lib/fx/types").Currency;
  metadata?: Record<string, string>;
} | null {
  const obj = event.data.object;
  if (!obj?.id || typeof obj.amount !== "number" || typeof obj.currency !== "string") return null;

  if (event.type === "payment_intent.succeeded") {
    return {
      type: "payment_intent.succeeded",
      intentId: obj.id,
      amountMinor: obj.amount,
      currency: obj.currency.toUpperCase() as import("@/lib/fx/types").Currency,
    };
  }
  if (event.type === "payment_intent.payment_failed") {
    return {
      type: "payment_intent.payment_failed",
      intentId: obj.id,
      amountMinor: obj.amount,
      currency: obj.currency.toUpperCase() as import("@/lib/fx/types").Currency,
    };
  }
  if (event.type === "payment_intent.canceled") {
    return {
      type: "payment_intent.canceled",
      intentId: obj.id,
      amountMinor: obj.amount,
      currency: obj.currency.toUpperCase() as import("@/lib/fx/types").Currency,
    };
  }
  return null;
}

/** Constant-time string compare — same shape as the Razorpay variant. */
export function safeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
