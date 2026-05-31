/**
 * PayPalProvider unit tests — Plan P4.C015.
 *
 * Same coverage shape as the Razorpay + Stripe suites: pure helpers,
 * the OAuth + Orders API request shapes, the event-shape translator,
 * and the (cert-based) webhook verification stubbed at the fetch
 * boundary. The full Smart Button flow against real sandbox creds is
 * gated on the user wiring credentials per the runbook.
 */

import { describe, expect, it, vi } from "vitest";
import {
  mapPayPalEvent,
  minorToPayPalAmount,
  PayPalProvider,
  paypalAmountToMinor,
  paypalCreateOrderRequestBody,
} from "@/lib/integrations/payment/paypal";

const TEST_CLIENT_ID = "client_id_test";
const TEST_CLIENT_SECRET = "client_secret_test";
const TEST_WEBHOOK_ID = "WH-TEST-1";

function build(opts?: { fetchImpl?: typeof fetch; now?: number }) {
  return new PayPalProvider({
    clientId: TEST_CLIENT_ID,
    clientSecret: TEST_CLIENT_SECRET,
    webhookId: TEST_WEBHOOK_ID,
    env: "sandbox",
    now: opts?.now ? () => opts.now! : undefined,
    fetchImpl: opts?.fetchImpl,
  });
}

describe("minorToPayPalAmount", () => {
  it("formats USD/EUR with 2 decimals", () => {
    expect(minorToPayPalAmount(300_00, "USD")).toBe("300.00");
    expect(minorToPayPalAmount(1234_56, "EUR")).toBe("1234.56");
    expect(minorToPayPalAmount(5, "USD")).toBe("0.05");
  });

  it("formats zero-decimal currencies (JPY) as whole strings", () => {
    expect(minorToPayPalAmount(12_345, "JPY")).toBe("12345");
    expect(minorToPayPalAmount(0, "HUF")).toBe("0");
  });

  it("pads short fractions to two digits", () => {
    expect(minorToPayPalAmount(105, "USD")).toBe("1.05");
  });
});

describe("paypalAmountToMinor", () => {
  it("is the inverse of minorToPayPalAmount for USD", () => {
    expect(paypalAmountToMinor("300.00", "USD")).toBe(300_00);
    expect(paypalAmountToMinor("0.05", "USD")).toBe(5);
  });

  it("treats JPY without decimal multiplication", () => {
    expect(paypalAmountToMinor("12345", "JPY")).toBe(12_345);
  });
});

describe("paypalCreateOrderRequestBody", () => {
  it("uses CAPTURE intent for up-front money movement", () => {
    const body = paypalCreateOrderRequestBody({ amountMinor: 300_00, currency: "USD" });
    expect(body.intent).toBe("CAPTURE");
  });

  it("places amount under purchase_units[0].amount with uppercase currency", () => {
    const body = paypalCreateOrderRequestBody({ amountMinor: 1234_56, currency: "eur" });
    expect(body.purchase_units[0]?.amount.currency_code).toBe("EUR");
    expect(body.purchase_units[0]?.amount.value).toBe("1234.56");
  });

  it("threads buyer_email metadata into custom_id for ops reconciliation", () => {
    const body = paypalCreateOrderRequestBody({
      amountMinor: 1,
      currency: "USD",
      metadata: { buyer_email: "a@b.c", ship_to_country: "DE" },
    });
    expect(body.purchase_units[0]?.custom_id).toBe("a@b.c");
  });
});

describe("mapPayPalEvent", () => {
  function paymentCompleted(): Parameters<typeof mapPayPalEvent>[0] {
    return {
      id: "WH-EVT-1",
      event_type: "PAYMENT.CAPTURE.COMPLETED",
      resource_type: "capture",
      resource: {
        id: "CAPTURE_ID_1",
        amount: { value: "300.00", currency_code: "USD" },
        supplementary_data: { related_ids: { order_id: "PAYPAL_ORDER_1" } },
      },
      create_time: "2026-06-01T00:00:00Z",
    };
  }

  it("maps PAYMENT.CAPTURE.COMPLETED to payment_intent.succeeded", () => {
    const mapped = mapPayPalEvent(paymentCompleted());
    expect(mapped).not.toBeNull();
    expect(mapped?.type).toBe("payment_intent.succeeded");
    expect(mapped?.intentId).toBe("PAYPAL_ORDER_1");
    expect(mapped?.amountMinor).toBe(300_00);
    expect(mapped?.currency).toBe("USD");
    expect(mapped?.metadata?.paypal_capture_id).toBe("CAPTURE_ID_1");
  });

  it("falls back to resource.id when supplementary_data is missing", () => {
    const ev = paymentCompleted();
    ev.resource.supplementary_data = undefined;
    const mapped = mapPayPalEvent(ev);
    expect(mapped?.intentId).toBe("CAPTURE_ID_1");
  });

  it("maps PAYMENT.CAPTURE.DENIED to payment_intent.payment_failed", () => {
    const mapped = mapPayPalEvent({
      ...paymentCompleted(),
      event_type: "PAYMENT.CAPTURE.DENIED",
    });
    expect(mapped?.type).toBe("payment_intent.payment_failed");
  });

  it("returns null when amount is missing on a capture event", () => {
    const ev = paymentCompleted();
    ev.resource.amount = undefined;
    expect(mapPayPalEvent(ev)).toBeNull();
  });

  it("ignores non-actionable events like CHECKOUT.ORDER.APPROVED", () => {
    const ev = paymentCompleted();
    ev.event_type = "CHECKOUT.ORDER.APPROVED";
    expect(mapPayPalEvent(ev)).toBeNull();
  });
});

describe("PayPalProvider.confirmIntent", () => {
  it("throws — PayPal confirms via the Smart Button", async () => {
    const provider = build();
    await expect(() =>
      provider.confirmIntent({
        intentId: "ORDER",
        clientSecret: "ORDER",
        method: { kind: "wallet", wallet: "paypal" },
      }),
    ).rejects.toThrow(/Smart Button/);
  });
});

describe("PayPalProvider OAuth caching", () => {
  it("only hits /v1/oauth2/token once across two createIntents", async () => {
    let tokenCalls = 0;
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/v1/oauth2/token")) {
        tokenCalls++;
        return new Response(
          JSON.stringify({ access_token: "TOKEN_1", expires_in: 32_400 }), // 9h
          { status: 200 },
        );
      }
      if (url.endsWith("/v2/checkout/orders")) {
        return new Response(JSON.stringify({ id: "ORDER_1", status: "CREATED", links: [] }), {
          status: 201,
        });
      }
      throw new Error(`unexpected fetch to ${url}`);
    });

    const provider = build({ fetchImpl, now: 1_700_000_000_000 });
    await provider.createIntent({ amountMinor: 100, currency: "USD" });
    await provider.createIntent({ amountMinor: 100, currency: "USD" });
    expect(tokenCalls).toBe(1);
  });

  it("refreshes the token after expiry", async () => {
    let tokenCalls = 0;
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/v1/oauth2/token")) {
        tokenCalls++;
        return new Response(
          JSON.stringify({ access_token: `TOKEN_${tokenCalls}`, expires_in: 60 }),
          {
            status: 200,
          },
        );
      }
      if (url.endsWith("/v2/checkout/orders")) {
        return new Response(JSON.stringify({ id: "ORDER_1", status: "CREATED", links: [] }), {
          status: 201,
        });
      }
      throw new Error(`unexpected fetch to ${url}`);
    });

    let now = 1_700_000_000_000;
    const provider = new PayPalProvider({
      clientId: TEST_CLIENT_ID,
      clientSecret: TEST_CLIENT_SECRET,
      webhookId: TEST_WEBHOOK_ID,
      env: "sandbox",
      now: () => now,
      fetchImpl,
    });
    await provider.createIntent({ amountMinor: 100, currency: "USD" });
    // Advance past the expires_in window (60s) — token must be refreshed.
    now += 70_000;
    await provider.createIntent({ amountMinor: 100, currency: "USD" });
    expect(tokenCalls).toBe(2);
  });
});

describe("PayPalProvider.webhookHandler", () => {
  const validHeaders = {
    "paypal-auth-algo": "SHA256withRSA",
    "paypal-cert-url": "https://example.test/cert.pem",
    "paypal-transmission-id": "TX-1",
    "paypal-transmission-sig": "sig-bytes",
    "paypal-transmission-time": "2026-06-01T00:00:00Z",
  };

  function buildWithVerifier(verdict: "SUCCESS" | "FAILURE") {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/v1/oauth2/token")) {
        return new Response(JSON.stringify({ access_token: "T", expires_in: 32_400 }), {
          status: 200,
        });
      }
      if (url.endsWith("/v1/notifications/verify-webhook-signature")) {
        return new Response(JSON.stringify({ verification_status: verdict }), { status: 200 });
      }
      throw new Error(`unexpected fetch to ${url}`);
    });
    return build({ fetchImpl, now: 1_700_000_000_000 });
  }

  it("verifies + maps a PAYMENT.CAPTURE.COMPLETED when PayPal returns SUCCESS", async () => {
    const provider = buildWithVerifier("SUCCESS");
    const body = JSON.stringify({
      id: "WH-EVT-1",
      event_type: "PAYMENT.CAPTURE.COMPLETED",
      resource_type: "capture",
      resource: {
        id: "CAPTURE_ID_1",
        amount: { value: "300.00", currency_code: "USD" },
        supplementary_data: { related_ids: { order_id: "PAYPAL_ORDER_1" } },
      },
      create_time: "2026-06-01T00:00:00Z",
    });
    const result = await provider.webhookHandler({
      rawBody: body,
      signatureHeader: JSON.stringify(validHeaders),
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.event.intentId).toBe("PAYPAL_ORDER_1");
  });

  it("rejects when PayPal's verifier responds FAILURE", async () => {
    const provider = buildWithVerifier("FAILURE");
    const body = JSON.stringify({
      id: "WH-EVT-1",
      event_type: "PAYMENT.CAPTURE.COMPLETED",
      resource_type: "capture",
      resource: {
        id: "C",
        amount: { value: "1.00", currency_code: "USD" },
      },
      create_time: "x",
    });
    const result = await provider.webhookHandler({
      rawBody: body,
      signatureHeader: JSON.stringify(validHeaders),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("bad_signature");
  });

  it("rejects when one of PayPal's signature headers is missing", async () => {
    const provider = buildWithVerifier("SUCCESS");
    const missingOne = { ...validHeaders } as Record<string, string>;
    delete missingOne["paypal-transmission-sig"];
    const result = await provider.webhookHandler({
      rawBody: '{"event_type":"PAYMENT.CAPTURE.COMPLETED"}',
      signatureHeader: JSON.stringify(missingOne),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("bad_signature");
  });

  it("rejects malformed JSON bodies even with valid headers", async () => {
    const provider = buildWithVerifier("SUCCESS");
    const result = await provider.webhookHandler({
      rawBody: "not-json",
      signatureHeader: JSON.stringify(validHeaders),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("malformed");
  });

  it("rejects when the signature header isn't valid JSON", async () => {
    const provider = buildWithVerifier("SUCCESS");
    const result = await provider.webhookHandler({
      rawBody: '{"x":1}',
      signatureHeader: "<<<not-json>>>",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("bad_signature");
  });
});
