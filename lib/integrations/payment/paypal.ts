/**
 * PayPalProvider — Build Spec §15, Plan P4.C011-015.
 *
 * Wires PayPal (sandbox + live) behind the same PaymentProvider seam
 * Razorpay and Stripe slot into. The hosted Smart Button replaces the
 * haat card form on /checkout when PAYMENT_PROVIDER=paypal; downstream
 * order/escrow code stays untouched.
 *
 * PayPal's lifecycle is closer to Razorpay's than Stripe's — the buyer
 * approves inside PayPal's UI, the server captures, then we book:
 *
 *   server:  createIntent → POST /v2/checkout/orders
 *                           returns { id: "5O190127TN364715T", links }
 *   client:  PayPalScriptProvider loads the SDK with the public Client
 *            ID; <PayPalButtons /> opens PayPal's modal on click and
 *            calls our createOrder action; PayPal's onApprove callback
 *            gives the same order id back.
 *   server:  captureOrder → POST /v2/checkout/orders/{id}/capture
 *            actually moves the money; returns the capture id.
 *   server:  webhookHandler — PayPal's signatures are CERT-based, not
 *            HMAC; we POST the inbound headers + body + webhook id to
 *            PayPal's verify endpoint and trust its yes/no.
 *
 * OAuth: PayPal's REST API uses bearer tokens. The token endpoint
 * grants a token valid ~9 hours; we cache it in-process to avoid
 * hitting the OAuth surface on every checkout. The cache is per
 * provider instance, so factory reuse means one token per process.
 *
 * confirmIntent throws (same as Razorpay + Stripe): PayPal confirms
 * via the Smart Button on the client; calling it server-side is a
 * structural bug. Capture happens via captureOrder, not confirmIntent.
 *
 * Amounts: PayPal's Orders API takes amount as a STRING with the
 * currency's decimal places (e.g. "300.00", "1234.56"). The helper
 * minorToPayPalAmount handles the conversion + currency-specific
 * decimal placement (JPY/KRW/etc. have 0 decimals — Razorpay/Stripe
 * smallest-unit-only is simpler; PayPal forces the conversion).
 */

import type {
  ConfirmIntentInput,
  ConfirmIntentResult,
  CreateIntentInput,
  PaymentIntent,
  PaymentProvider,
  RefundIntentInput,
  RefundIntentResult,
  WebhookVerification,
} from "./types";

// ---------------------------------------------------------------------------
// PayPal API surface (only the shapes we touch)
// ---------------------------------------------------------------------------

type PayPalEnv = "sandbox" | "live";

const PAYPAL_API_HOSTS: Record<PayPalEnv, string> = {
  sandbox: "https://api-m.sandbox.paypal.com",
  live: "https://api-m.paypal.com",
};

type PayPalOrder = {
  id: string;
  status: "CREATED" | "SAVED" | "APPROVED" | "VOIDED" | "COMPLETED" | "PAYER_ACTION_REQUIRED";
  links: Array<{ href: string; rel: string; method: string }>;
};

type PayPalCapture = {
  id: string;
  status: "COMPLETED" | "DECLINED" | "FAILED" | "PENDING" | "REFUNDED" | "PARTIALLY_REFUNDED";
  payment_source?: Record<string, unknown>;
  purchase_units: Array<{
    payments: {
      captures: Array<{
        id: string;
        status: string;
        amount: { value: string; currency_code: string };
      }>;
    };
  }>;
};

type PayPalWebhookEvent = {
  id: string;
  event_type: string; // e.g. "PAYMENT.CAPTURE.COMPLETED"
  resource_type: string;
  resource: {
    id: string;
    status?: string;
    supplementary_data?: { related_ids?: { order_id?: string } };
    amount?: { value: string; currency_code: string };
    [key: string]: unknown;
  };
  create_time: string;
};

type PayPalVerifyResponse = {
  verification_status: "SUCCESS" | "FAILURE";
};

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export class PayPalProvider implements PaymentProvider {
  readonly name = "paypal" as const;

  private accessToken: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly opts: {
      clientId: string;
      clientSecret: string;
      webhookId: string;
      env: PayPalEnv;
      /** Test seam — defaults to the live wall-clock. */
      now?: () => number;
      fetchImpl?: typeof fetch;
    },
  ) {}

  private get apiHost(): string {
    return PAYPAL_API_HOSTS[this.opts.env];
  }

  private get fetchImpl(): typeof fetch {
    return this.opts.fetchImpl ?? fetch;
  }

  private nowMs(): number {
    return this.opts.now ? this.opts.now() : Date.now();
  }

  /**
   * OAuth client-credentials grant. Caches the token in-process so
   * we don't hit /v1/oauth2/token on every request. PayPal's tokens
   * are valid ~9 hours; we add a 60s safety margin.
   */
  private async getAccessToken(): Promise<string> {
    if (this.accessToken && this.accessToken.expiresAt - 60_000 > this.nowMs()) {
      return this.accessToken.value;
    }
    const credentials = Buffer.from(`${this.opts.clientId}:${this.opts.clientSecret}`).toString(
      "base64",
    );
    const res = await this.fetchImpl(`${this.apiHost}/v1/oauth2/token`, {
      method: "POST",
      headers: {
        authorization: `Basic ${credentials}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`PayPal OAuth failed (${res.status}): ${text || res.statusText}`);
    }
    const data = (await res.json()) as { access_token: string; expires_in: number };
    this.accessToken = {
      value: data.access_token,
      expiresAt: this.nowMs() + data.expires_in * 1000,
    };
    return data.access_token;
  }

  async createIntent(input: CreateIntentInput): Promise<PaymentIntent> {
    const token = await this.getAccessToken();
    const body = paypalCreateOrderRequestBody({
      amountMinor: input.amountMinor,
      currency: input.currency,
      metadata: input.metadata,
    });
    const res = await this.fetchImpl(`${this.apiHost}/v2/checkout/orders`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`PayPal Orders create failed (${res.status}): ${text || res.statusText}`);
    }
    const order = (await res.json()) as PayPalOrder;
    return {
      intentId: order.id,
      // PayPal has no clientSecret concept; we echo the order id so the
      // interface holds shape. The client uses the order id directly to
      // open the Smart Button.
      clientSecret: order.id,
      amountMinor: input.amountMinor,
      currency: input.currency,
      status: "requires_payment_method",
    };
  }

  async confirmIntent(_input: ConfirmIntentInput): Promise<ConfirmIntentResult> {
    throw new Error(
      "PayPalProvider.confirmIntent is not supported — PayPal confirms client-side via the Smart Button modal. Use captureOrder() after the buyer approves.",
    );
  }

  /**
   * Capture an approved PayPal order. Called from the server after the
   * client's PayPalButtons onApprove fires. Returns the capture id on
   * success; throws on a non-COMPLETED status so the caller can surface
   * the failure as a toast + leave the haat order unbooked.
   */
  async captureOrder(orderId: string): Promise<{ captureId: string; orderId: string }> {
    const token = await this.getAccessToken();
    const res = await this.fetchImpl(`${this.apiHost}/v2/checkout/orders/${orderId}/capture`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      // Empty body — PayPal infers capture parameters from the order.
      body: "{}",
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`PayPal Orders capture failed (${res.status}): ${text || res.statusText}`);
    }
    const result = (await res.json()) as PayPalCapture;
    if (result.status !== "COMPLETED") {
      throw new Error(`PayPal capture returned status ${result.status}; expected COMPLETED`);
    }
    const captureId = result.purchase_units[0]?.payments?.captures[0]?.id ?? result.id;
    return { captureId, orderId };
  }

  async refundIntent(_input: RefundIntentInput): Promise<RefundIntentResult> {
    // PayPal refunds against the capture_id, not the order_id (which is
    // what we pass as paymentIntentId). We don't persist the capture_id
    // anywhere at MVP — wiring that storage + the per-capture refund
    // path lives in P4.C056-060 (Smart Returns). Until then, an
    // explicit not_supported keeps the seam honest: escrow refund
    // attempts on PayPal-booked orders surface "talk to support" rather
    // than silent failure.
    return {
      ok: false,
      reason: "not_supported",
      message:
        "PayPal refunds need the capture id, which haat persists starting with the Smart Returns work in P4.C056. For now, refund manually from the PayPal dashboard and mark the escrow hold as refunded via admin tooling.",
    };
  }

  async webhookHandler(input: {
    rawBody: string;
    signatureHeader: string | null;
  }): Promise<WebhookVerification> {
    if (!input.rawBody) return { ok: false, reason: "malformed" };

    // PayPal sends multiple headers we need; we accept a single
    // serialized header string for the PaymentProvider interface and
    // expect the route handler to JSON-stringify the headers map.
    let parsedHeaders: Record<string, string>;
    try {
      parsedHeaders = input.signatureHeader ? JSON.parse(input.signatureHeader) : {};
    } catch {
      return { ok: false, reason: "bad_signature" };
    }

    const required = [
      "paypal-auth-algo",
      "paypal-cert-url",
      "paypal-transmission-id",
      "paypal-transmission-sig",
      "paypal-transmission-time",
    ] as const;
    for (const key of required) {
      if (!parsedHeaders[key]) {
        return { ok: false, reason: "bad_signature" };
      }
    }

    let parsedBody: PayPalWebhookEvent;
    try {
      parsedBody = JSON.parse(input.rawBody) as PayPalWebhookEvent;
    } catch {
      return { ok: false, reason: "malformed" };
    }

    // PayPal's verification API: POST the inbound headers + raw body +
    // our webhook id. If their response says SUCCESS, the event is
    // genuine; FAILURE means the signature didn't validate against
    // PayPal's cert chain.
    const token = await this.getAccessToken();
    const res = await this.fetchImpl(`${this.apiHost}/v1/notifications/verify-webhook-signature`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        auth_algo: parsedHeaders["paypal-auth-algo"],
        cert_url: parsedHeaders["paypal-cert-url"],
        transmission_id: parsedHeaders["paypal-transmission-id"],
        transmission_sig: parsedHeaders["paypal-transmission-sig"],
        transmission_time: parsedHeaders["paypal-transmission-time"],
        webhook_id: this.opts.webhookId,
        webhook_event: parsedBody,
      }),
    });
    if (!res.ok) return { ok: false, reason: "bad_signature" };
    const verdict = (await res.json()) as PayPalVerifyResponse;
    if (verdict.verification_status !== "SUCCESS") {
      return { ok: false, reason: "bad_signature" };
    }

    const mapped = mapPayPalEvent(parsedBody);
    if (!mapped) return { ok: false, reason: "malformed" };
    return { ok: true, event: mapped };
  }
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

/**
 * Currencies PayPal accepts with zero decimal places. Anything not in
 * this set takes the standard 2-decimal formatting.
 *
 * Source: PayPal currency-codes docs. JPY / HUF / TWD are the common
 * ones haat ships to; the full list is preserved for safety.
 */
const PAYPAL_ZERO_DECIMAL = new Set(["HUF", "JPY", "TWD"]);

/**
 * Convert minor-unit amount → PayPal's amount string. PayPal's Orders
 * API expects e.g. "300.00" for USD/EUR or "1234" for JPY.
 */
export function minorToPayPalAmount(amountMinor: number, currency: string): string {
  const code = currency.toUpperCase();
  if (PAYPAL_ZERO_DECIMAL.has(code)) {
    return String(Math.round(amountMinor));
  }
  // Standard 2-decimal currencies.
  const whole = Math.floor(amountMinor / 100);
  const fraction = (amountMinor % 100).toString().padStart(2, "0");
  return `${whole}.${fraction}`;
}

/** Build the body for POST /v2/checkout/orders. */
export function paypalCreateOrderRequestBody(input: {
  amountMinor: number;
  currency: string;
  metadata?: Record<string, string>;
}): {
  intent: "CAPTURE";
  purchase_units: Array<{
    amount: { currency_code: string; value: string };
    custom_id?: string;
  }>;
} {
  return {
    // CAPTURE = take the money immediately on order approve. AUTHORIZE
    // is a hold-then-capture flow used when haat would do something
    // out-of-band before charging; we capture up-front because escrow
    // happens on our side, not PayPal's.
    intent: "CAPTURE",
    purchase_units: [
      {
        amount: {
          currency_code: input.currency.toUpperCase(),
          value: minorToPayPalAmount(input.amountMinor, input.currency),
        },
        // Metadata flows into the webhook event; we surface the buyer
        // email in custom_id so support can reconcile orphans against
        // PayPal's dashboard.
        custom_id: input.metadata?.buyer_email,
      },
    ],
  };
}

/** Translate a PayPal event into the canonical PaymentEvent shape. */
export function mapPayPalEvent(event: PayPalWebhookEvent): {
  type: "payment_intent.succeeded" | "payment_intent.payment_failed" | "payment_intent.canceled";
  intentId: string;
  amountMinor: number;
  currency: import("@/lib/fx/types").Currency;
  metadata?: Record<string, string>;
} | null {
  // The order id lives on resource.supplementary_data.related_ids.order_id
  // for capture events; resource.id is the capture id itself.
  const orderId = event.resource.supplementary_data?.related_ids?.order_id ?? event.resource.id;
  const amount = event.resource.amount;

  if (event.event_type === "PAYMENT.CAPTURE.COMPLETED") {
    if (!amount) return null;
    return {
      type: "payment_intent.succeeded",
      intentId: orderId,
      amountMinor: paypalAmountToMinor(amount.value, amount.currency_code),
      currency: amount.currency_code.toUpperCase() as import("@/lib/fx/types").Currency,
      metadata: { paypal_capture_id: event.resource.id },
    };
  }
  if (
    event.event_type === "PAYMENT.CAPTURE.DENIED" ||
    event.event_type === "PAYMENT.CAPTURE.REVERSED"
  ) {
    if (!amount) return null;
    return {
      type: "payment_intent.payment_failed",
      intentId: orderId,
      amountMinor: paypalAmountToMinor(amount.value, amount.currency_code),
      currency: amount.currency_code.toUpperCase() as import("@/lib/fx/types").Currency,
    };
  }
  // CHECKOUT.ORDER.APPROVED, CHECKOUT.ORDER.VOIDED, refund events: not
  // actionable for the orders.status flip. The route handler logs
  // them as acknowledged.
  return null;
}

/** PayPal's amount string → minor units. Inverse of minorToPayPalAmount. */
export function paypalAmountToMinor(value: string, currency: string): number {
  if (PAYPAL_ZERO_DECIMAL.has(currency.toUpperCase())) {
    return Math.round(Number.parseFloat(value));
  }
  return Math.round(Number.parseFloat(value) * 100);
}
