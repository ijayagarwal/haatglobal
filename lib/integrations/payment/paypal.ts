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
  RetrievedPayment,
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

/** GET /v2/checkout/orders/{id} — the fields the payment check reads. */
type PayPalOrderDetails = {
  id: string;
  status: string;
  purchase_units?: Array<{
    amount?: { value: string; currency_code: string };
    payments?: {
      captures?: Array<{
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

  /**
   * PayPal's own record of the order. Only COMPLETED captures count as
   * money received — an APPROVED order is a buyer's yes, not a transfer.
   */
  async retrievePayment(intentId: string): Promise<RetrievedPayment> {
    const token = await this.getAccessToken();
    const res = await this.fetchImpl(
      `${this.apiHost}/v2/checkout/orders/${encodeURIComponent(intentId)}`,
      {
        method: "GET",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      },
    );
    if (!res.ok) {
      if (res.status === 404 || res.status === 422) {
        return { ok: false, reason: "not_found", message: "PayPal has no such order." };
      }
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        reason: "provider_error",
        message: `PayPal order lookup failed (${res.status}): ${text || res.statusText}`,
      };
    }
    return mapPayPalOrderToPayment((await res.json()) as PayPalOrderDetails);
  }

  /**
   * PayPal refunds against the capture id, not the order id we store as the
   * paymentIntentId. Rather than persisting a second id, resolve it from the
   * order itself (one extra GET) and refund that capture. The currency comes
   * from the capture, so a partial refund is always in the money that was
   * actually taken.
   */
  async refundIntent(input: RefundIntentInput): Promise<RefundIntentResult> {
    const token = await this.getAccessToken();
    const orderRes = await this.fetchImpl(
      `${this.apiHost}/v2/checkout/orders/${encodeURIComponent(input.intentId)}`,
      { method: "GET", headers: { authorization: `Bearer ${token}` } },
    );
    if (!orderRes.ok) {
      if (orderRes.status === 404) {
        return { ok: false, reason: "not_found", message: "PayPal order not found." };
      }
      const text = await orderRes.text().catch(() => "");
      return {
        ok: false,
        reason: "provider_error",
        message: `PayPal order lookup failed (${orderRes.status}): ${text || orderRes.statusText}`,
      };
    }
    const order = (await orderRes.json()) as PayPalOrderDetails;
    const capture = order.purchase_units
      ?.flatMap((u) => u.payments?.captures ?? [])
      .find((c) => c.status === "COMPLETED" || c.status === "PARTIALLY_REFUNDED");
    if (!capture) {
      return {
        ok: false,
        reason: "already_refunded",
        message: "No refundable PayPal capture on this order.",
      };
    }

    const body =
      input.amountMinor !== undefined
        ? {
            amount: {
              value: minorToPayPalAmount(input.amountMinor, capture.amount.currency_code),
              currency_code: capture.amount.currency_code,
            },
          }
        : {};
    const res = await this.fetchImpl(
      `${this.apiHost}/v2/payments/captures/${encodeURIComponent(capture.id)}/refund`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          // Same refund requested twice (an admin double-click, a retried
          // action) must not refund twice.
          "PayPal-Request-Id": `haat-refund-${input.intentId}-${input.amountMinor ?? "full"}`,
        },
        body: JSON.stringify(body),
      },
    );
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      if (text.includes("CAPTURE_FULLY_REFUNDED") || text.includes("REFUND_AMOUNT_EXCEEDED")) {
        return { ok: false, reason: "already_refunded", message: text };
      }
      return {
        ok: false,
        reason: "provider_error",
        message: `PayPal refund failed (${res.status}): ${text || res.statusText}`,
      };
    }
    const refund = (await res.json()) as {
      id: string;
      amount?: { value: string; currency_code: string };
    };
    return {
      ok: true,
      refundId: refund.id,
      refundedMinor: refund.amount
        ? paypalAmountToMinor(refund.amount.value, refund.amount.currency_code)
        : paypalAmountToMinor(capture.amount.value, capture.amount.currency_code),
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

/**
 * PayPal order → provider-neutral RetrievedPayment. Sums COMPLETED captures
 * across purchase units (haat creates exactly one unit, but a sum is the
 * honest reading if that ever changes).
 */
export function mapPayPalOrderToPayment(order: PayPalOrderDetails): RetrievedPayment {
  let captured = 0;
  let currency = order.purchase_units?.[0]?.amount?.currency_code ?? "";
  for (const unit of order.purchase_units ?? []) {
    for (const capture of unit.payments?.captures ?? []) {
      if (capture.status !== "COMPLETED") continue;
      captured += paypalAmountToMinor(capture.amount.value, capture.amount.currency_code);
      currency = capture.amount.currency_code;
    }
  }
  return {
    ok: true,
    paid: order.status === "COMPLETED" && captured > 0,
    amountMinor: captured,
    currency: currency.toUpperCase(),
    status: order.status,
  };
}

/** PayPal's amount string → minor units. Inverse of minorToPayPalAmount. */
export function paypalAmountToMinor(value: string, currency: string): number {
  if (PAYPAL_ZERO_DECIMAL.has(currency.toUpperCase())) {
    return Math.round(Number.parseFloat(value));
  }
  return Math.round(Number.parseFloat(value) * 100);
}
