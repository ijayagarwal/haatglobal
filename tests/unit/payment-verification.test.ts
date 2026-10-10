/**
 * Payment verification — the proof createOrder demands before it books a
 * paid order. Covers the pure rule (assessPayment), each provider's mapping
 * of its own record into that rule's input, and PayPal's capture-id refund.
 *
 * The scenarios that matter are the attacks the old flow allowed: an intent
 * that was never paid, one paid in another currency, and one paid for less
 * than the cart it's presented with.
 */

import { describe, expect, it, vi } from "vitest";
import { assessPayment } from "@/lib/checkout/payment-assessment";
import { mapPayPalOrderToPayment, PayPalProvider } from "@/lib/integrations/payment/paypal";
import { mapRazorpayOrderToPayment, RazorpayProvider } from "@/lib/integrations/payment/razorpay";
import { StripeProvider } from "@/lib/integrations/payment/stripe";

const expected = { amountMinor: 12_500, currency: "USD" };

describe("assessPayment", () => {
  it("accepts a captured payment that covers the total exactly", () => {
    const r = assessPayment(
      { ok: true, paid: true, amountMinor: 12_500, currency: "USD", status: "paid" },
      expected,
    );
    expect(r).toEqual({ ok: true, paidMinor: 12_500, overpaidMinor: 0 });
  });

  it("accepts an overpayment and reports the difference", () => {
    const r = assessPayment(
      { ok: true, paid: true, amountMinor: 13_000, currency: "usd", status: "paid" },
      expected,
    );
    expect(r).toEqual({ ok: true, paidMinor: 13_000, overpaidMinor: 500 });
  });

  it("rejects an intent the PSP says isn't captured", () => {
    const r = assessPayment(
      { ok: true, paid: false, amountMinor: 0, currency: "USD", status: "created" },
      expected,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("not_paid");
  });

  it("rejects a cheaper payment presented for a dearer cart", () => {
    const r = assessPayment(
      { ok: true, paid: true, amountMinor: 100, currency: "USD", status: "paid" },
      expected,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("underpaid");
  });

  it("rejects a payment taken in a different currency", () => {
    const r = assessPayment(
      { ok: true, paid: true, amountMinor: 12_500, currency: "INR", status: "paid" },
      expected,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("currency_mismatch");
  });

  it("distinguishes an unknown intent from a provider outage", () => {
    const missing = assessPayment({ ok: false, reason: "not_found", message: "nope" }, expected);
    const outage = assessPayment({ ok: false, reason: "provider_error", message: "503" }, expected);
    expect(missing.ok === false && missing.reason).toBe("not_found");
    expect(outage.ok === false && outage.reason).toBe("lookup_failed");
  });
});

describe("mapRazorpayOrderToPayment", () => {
  it("treats a paid order's amount_paid as the captured amount", () => {
    expect(
      mapRazorpayOrderToPayment({
        status: "paid",
        amount: 50_000,
        amount_paid: 50_000,
        currency: "inr",
      }),
    ).toEqual({ ok: true, paid: true, amountMinor: 50_000, currency: "INR", status: "paid" });
  });

  it("an attempted order is not paid", () => {
    const r = mapRazorpayOrderToPayment({
      status: "attempted",
      amount: 50_000,
      amount_paid: 0,
      currency: "INR",
    });
    expect(r.ok && r.paid).toBe(false);
  });
});

describe("mapPayPalOrderToPayment", () => {
  it("sums only COMPLETED captures", () => {
    const r = mapPayPalOrderToPayment({
      id: "5O190127TN364715T",
      status: "COMPLETED",
      purchase_units: [
        {
          amount: { value: "125.00", currency_code: "USD" },
          payments: {
            captures: [
              {
                id: "CAP1",
                status: "COMPLETED",
                amount: { value: "125.00", currency_code: "USD" },
              },
              { id: "CAP2", status: "DECLINED", amount: { value: "99.00", currency_code: "USD" } },
            ],
          },
        },
      ],
    });
    expect(r).toEqual({
      ok: true,
      paid: true,
      amountMinor: 12_500,
      currency: "USD",
      status: "COMPLETED",
    });
  });

  it("an APPROVED order (buyer said yes, nothing captured) is not paid", () => {
    const r = mapPayPalOrderToPayment({
      id: "X",
      status: "APPROVED",
      purchase_units: [{ amount: { value: "125.00", currency_code: "USD" } }],
    });
    expect(r.ok && r.paid).toBe(false);
    expect(r.ok && r.amountMinor).toBe(0);
  });
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("RazorpayProvider.retrievePayment", () => {
  it("reads GET /v1/orders/{id}", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      expect(String(input)).toBe("https://api.razorpay.com/v1/orders/order_ABC");
      return jsonResponse({
        id: "order_ABC",
        status: "paid",
        amount: 900,
        amount_paid: 900,
        currency: "INR",
      });
    });
    const p = new RazorpayProvider({
      keyId: "rzp_test_x",
      keySecret: "secret",
      webhookSecret: "wh",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const r = await p.retrievePayment("order_ABC");
    expect(r).toEqual({ ok: true, paid: true, amountMinor: 900, currency: "INR", status: "paid" });
  });

  it("maps a 400/404 to not_found", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: { code: "BAD_REQUEST_ERROR" } }, 400),
    );
    const p = new RazorpayProvider({
      keyId: "k",
      keySecret: "s",
      webhookSecret: "w",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const r = await p.retrievePayment("made_up");
    expect(r.ok === false && r.reason).toBe("not_found");
  });
});

describe("StripeProvider.retrievePayment", () => {
  it("only a succeeded intent counts, using amount_received", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        id: "pi_1",
        object: "payment_intent",
        amount: 2000,
        amount_received: 2000,
        currency: "gbp",
        client_secret: "x",
        status: "succeeded",
      }),
    );
    const p = new StripeProvider({
      secretKey: "sk_test",
      webhookSecret: "whsec",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(await p.retrievePayment("pi_1")).toEqual({
      ok: true,
      paid: true,
      amountMinor: 2000,
      currency: "GBP",
      status: "succeeded",
    });
  });
});

describe("PayPalProvider refunds", () => {
  function build(fetchImpl: typeof fetch) {
    return new PayPalProvider({
      clientId: "id",
      clientSecret: "secret",
      webhookId: "WH",
      env: "sandbox",
      now: () => 1_700_000_000_000,
      fetchImpl,
    });
  }

  it("resolves the capture id from the order, then refunds that capture", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.endsWith("/v1/oauth2/token")) {
        return jsonResponse({ access_token: "tok", expires_in: 3600 });
      }
      if (url.endsWith("/v2/checkout/orders/ORDER1")) {
        return jsonResponse({
          id: "ORDER1",
          status: "COMPLETED",
          purchase_units: [
            {
              payments: {
                captures: [
                  {
                    id: "CAP9",
                    status: "COMPLETED",
                    amount: { value: "40.00", currency_code: "USD" },
                  },
                ],
              },
            },
          ],
        });
      }
      if (url.endsWith("/v2/payments/captures/CAP9/refund")) {
        expect(JSON.parse(String(init?.body))).toEqual({
          amount: { value: "15.00", currency_code: "USD" },
        });
        return jsonResponse({ id: "REF1", amount: { value: "15.00", currency_code: "USD" } }, 201);
      }
      return jsonResponse({}, 404);
    });
    const r = await build(fetchImpl as unknown as typeof fetch).refundIntent({
      intentId: "ORDER1",
      amountMinor: 1500,
    });
    expect(r).toEqual({ ok: true, refundId: "REF1", refundedMinor: 1500 });
    expect(calls.some((c) => c.startsWith("POST") && c.includes("/captures/CAP9/refund"))).toBe(
      true,
    );
  });

  it("reports already_refunded when no capture is refundable", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith("/v1/oauth2/token"))
        return jsonResponse({ access_token: "t", expires_in: 3600 });
      return jsonResponse({
        id: "ORDER2",
        status: "COMPLETED",
        purchase_units: [
          {
            payments: {
              captures: [
                { id: "C", status: "REFUNDED", amount: { value: "1.00", currency_code: "USD" } },
              ],
            },
          },
        ],
      });
    });
    const r = await build(fetchImpl as unknown as typeof fetch).refundIntent({
      intentId: "ORDER2",
    });
    expect(r.ok === false && r.reason).toBe("already_refunded");
  });
});
