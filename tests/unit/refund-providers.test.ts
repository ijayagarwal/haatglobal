/**
 * Provider refund tests — Plan P4.C020.
 *
 * Mock + Razorpay + Stripe each ship a refundIntent method. PayPal
 * stubs not_supported pending P4.C056. These tests pin:
 *   • Mock refunds its own intent ids only.
 *   • Razorpay's two-hop flow (list payments → refund the captured one).
 *   • Stripe's form-encoded refund + the reason translation.
 *   • PayPal's not_supported short-circuit.
 */

import { describe, expect, it, vi } from "vitest";
import { MockPaymentProvider } from "@/lib/integrations/payment/mock";
import { PayPalProvider } from "@/lib/integrations/payment/paypal";
import { RazorpayProvider } from "@/lib/integrations/payment/razorpay";
import { StripeProvider } from "@/lib/integrations/payment/stripe";

function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

describe("MockPaymentProvider.refundIntent", () => {
  it("refunds its own intent ids with a synthetic re_mock_ id", async () => {
    const provider = new MockPaymentProvider();
    const result = await provider.refundIntent!({
      intentId: "pi_mock_abcdefabcdefabcdefabcdef",
      amountMinor: 300_00,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.refundId.startsWith("re_mock_")).toBe(true);
      expect(result.refundedMinor).toBe(300_00);
    }
  });

  it("rejects intent ids that aren't mock-shaped", async () => {
    const provider = new MockPaymentProvider();
    const result = await provider.refundIntent!({ intentId: "order_real_1" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_found");
  });
});

describe("RazorpayProvider.refundIntent", () => {
  function build(fetchImpl: typeof fetch) {
    return new RazorpayProvider({
      keyId: "rzp_test_x",
      keySecret: "secret_x",
      webhookSecret: "wh",
      fetchImpl,
    });
  }

  it("lists payments on the order, then refunds the captured one", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = urlOf(input);
      calls.push(url);
      if (url.endsWith("/v1/orders/order_abc/payments")) {
        return new Response(
          JSON.stringify({
            items: [
              { id: "pay_failed", status: "failed" },
              { id: "pay_captured", status: "captured" },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/v1/payments/pay_captured/refund")) {
        return new Response(JSON.stringify({ id: "rfnd_1", amount: 300_00 }), { status: 200 });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    const provider = build(fetchImpl);
    const result = await provider.refundIntent({
      intentId: "order_abc",
      amountMinor: 300_00,
      reason: "requested_by_customer",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.refundId).toBe("rfnd_1");
      expect(result.refundedMinor).toBe(300_00);
    }
    expect(calls[0]).toContain("/orders/order_abc/payments");
    expect(calls[1]).toContain("/payments/pay_captured/refund");
  });

  it("returns not_found when no captured payment exists", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = urlOf(input);
      if (url.endsWith("/payments")) {
        return new Response(
          JSON.stringify({ items: [{ id: "pay_authorized", status: "authorized" }] }),
          {
            status: 200,
          },
        );
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    const provider = build(fetchImpl);
    const result = await provider.refundIntent({ intentId: "order_x" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_found");
  });

  it("translates 404 on the list to not_found", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("{}", { status: 404, statusText: "Not Found" }),
    );
    const provider = build(fetchImpl);
    const result = await provider.refundIntent({ intentId: "order_missing" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_found");
  });

  it("detects already-refunded on the refund POST", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = urlOf(input);
      if (url.endsWith("/payments")) {
        return new Response(JSON.stringify({ items: [{ id: "pay_1", status: "captured" }] }), {
          status: 200,
        });
      }
      // Razorpay sends 400 with "already" in the body for re-refund.
      return new Response(
        JSON.stringify({
          error: { code: "BAD_REQUEST_ERROR", description: "Payment already refunded" },
        }),
        { status: 400 },
      );
    });
    const provider = build(fetchImpl);
    const result = await provider.refundIntent({ intentId: "order_x" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("already_refunded");
  });
});

describe("StripeProvider.refundIntent", () => {
  function build(fetchImpl: typeof fetch) {
    return new StripeProvider({
      secretKey: "sk_test_x",
      webhookSecret: "wh",
      fetchImpl,
    });
  }

  it("posts payment_intent + amount as form-url-encoded body", async () => {
    let receivedBody: URLSearchParams | null = null;
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      receivedBody = init?.body as URLSearchParams;
      return new Response(JSON.stringify({ id: "re_1", amount: 300_00 }), { status: 200 });
    });
    const provider = build(fetchImpl);
    const result = await provider.refundIntent({
      intentId: "pi_test_1",
      amountMinor: 300_00,
      reason: "requested_by_customer",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.refundId).toBe("re_1");
      expect(result.refundedMinor).toBe(300_00);
    }
    expect(receivedBody!.get("payment_intent")).toBe("pi_test_1");
    expect(receivedBody!.get("amount")).toBe("30000");
    expect(receivedBody!.get("reason")).toBe("requested_by_customer");
  });

  it("translates reason='other' to Stripe's 'requested_by_customer'", async () => {
    let receivedBody: URLSearchParams | null = null;
    const fetchImpl = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      receivedBody = init?.body as URLSearchParams;
      return new Response(JSON.stringify({ id: "re_1", amount: 1 }), { status: 200 });
    });
    const provider = build(fetchImpl);
    await provider.refundIntent({ intentId: "pi_x", reason: "other" });
    expect(receivedBody!.get("reason")).toBe("requested_by_customer");
  });

  it("omits amount when not provided (full refund)", async () => {
    let receivedBody: URLSearchParams | null = null;
    const fetchImpl = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      receivedBody = init?.body as URLSearchParams;
      return new Response(JSON.stringify({ id: "re_1", amount: 1 }), { status: 200 });
    });
    const provider = build(fetchImpl);
    await provider.refundIntent({ intentId: "pi_x" });
    expect(receivedBody!.get("amount")).toBeNull();
  });

  it("translates a 404 to not_found", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 404, statusText: "NF" }));
    const provider = build(fetchImpl);
    const result = await provider.refundIntent({ intentId: "pi_missing" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_found");
  });

  it("detects already-refunded by error body", async () => {
    const fetchImpl = vi.fn(async () => new Response("charge already refunded", { status: 400 }));
    const provider = build(fetchImpl);
    const result = await provider.refundIntent({ intentId: "pi_x" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("already_refunded");
  });
});

describe("PayPalProvider.refundIntent", () => {
  // PayPal refunds against the capture id; the provider resolves it from the
  // order (the id haat stores) and refunds that capture. A full refund sends
  // an empty body so PayPal refunds the whole remaining capture.
  it("refunds the order's completed capture in full", async () => {
    const seen: Array<{ url: string; body: string | undefined }> = [];
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      seen.push({ url, body: init?.body as string | undefined });
      const json = (b: unknown, status = 200) =>
        new Response(JSON.stringify(b), {
          status,
          headers: { "content-type": "application/json" },
        });
      if (url.endsWith("/v1/oauth2/token")) return json({ access_token: "t", expires_in: 3600 });
      if (url.endsWith("/v2/checkout/orders/ORDER_X")) {
        return json({
          id: "ORDER_X",
          status: "COMPLETED",
          purchase_units: [
            {
              payments: {
                captures: [
                  {
                    id: "CAP_1",
                    status: "COMPLETED",
                    amount: { value: "80.00", currency_code: "USD" },
                  },
                ],
              },
            },
          ],
        });
      }
      if (url.endsWith("/v2/payments/captures/CAP_1/refund")) {
        return json({ id: "REF_1", amount: { value: "80.00", currency_code: "USD" } }, 201);
      }
      return json({}, 404);
    }) as unknown as typeof fetch;
    const provider = new PayPalProvider({
      clientId: "x",
      clientSecret: "y",
      webhookId: "WH",
      env: "sandbox",
      fetchImpl,
    });
    const result = await provider.refundIntent({ intentId: "ORDER_X" });
    expect(result).toEqual({ ok: true, refundId: "REF_1", refundedMinor: 8000 });
    const refundCall = seen.find((s) => s.url.endsWith("/refund"));
    expect(refundCall?.body).toBe("{}");
  });
});
