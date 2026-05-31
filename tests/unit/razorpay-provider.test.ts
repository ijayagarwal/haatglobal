/**
 * RazorpayProvider unit tests — Plan P4.C005.
 *
 * These cover the parts we can verify without an actual Razorpay
 * account: the HMAC signature math, the Razorpay Orders API request
 * body shape, and the event-shape translator. The full flow against
 * real test-mode keys is gated on the user wiring credentials per
 * docs/runbooks/payment-providers.md; once those exist the integration
 * smoke is a single curl against /api/v1/webhooks/razorpay.
 */

import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  mapRazorpayEvent,
  RazorpayProvider,
  razorpayOrderRequestBody,
  safeStringEqual,
} from "@/lib/integrations/payment/razorpay";

const TEST_KEY_ID = "rzp_test_dummy_key_id";
const TEST_KEY_SECRET = "dummy_key_secret_value";
const TEST_WEBHOOK_SECRET = "dummy_webhook_secret_value";

function build() {
  return new RazorpayProvider({
    keyId: TEST_KEY_ID,
    keySecret: TEST_KEY_SECRET,
    webhookSecret: TEST_WEBHOOK_SECRET,
  });
}

describe("razorpayOrderRequestBody", () => {
  it("includes payment_capture: 1 so payment captures immediately on success", () => {
    const body = razorpayOrderRequestBody({
      amountMinor: 300_00,
      currency: "USD",
      receipt: "haat_abc123",
    });
    expect(body.payment_capture).toBe(1);
  });

  it("forwards amount in minor units exactly — no scaling", () => {
    // Razorpay's Orders API takes paise/cents directly. Our landed-cost
    // engine already produces minor units; the provider must not
    // double-multiply.
    const body = razorpayOrderRequestBody({
      amountMinor: 1234_56,
      currency: "EUR",
      receipt: "haat_x",
    });
    expect(body.amount).toBe(1234_56);
    expect(body.currency).toBe("EUR");
  });

  it("threads the receipt + notes through", () => {
    const body = razorpayOrderRequestBody({
      amountMinor: 100,
      currency: "INR",
      receipt: "haat_receipt_42",
      notes: { buyer_email: "a@b.c" },
    });
    expect(body.receipt).toBe("haat_receipt_42");
    expect(body.notes).toEqual({ buyer_email: "a@b.c" });
  });
});

describe("RazorpayProvider.verifyCheckoutSignature", () => {
  it("accepts a signature signed over order_id|payment_id with KEY_SECRET", () => {
    const provider = build();
    const razorpayOrderId = "order_test_1";
    const razorpayPaymentId = "pay_test_1";
    const signature = createHmac("sha256", TEST_KEY_SECRET)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest("hex");

    expect(
      provider.verifyCheckoutSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: signature,
      }),
    ).toBe(true);
  });

  it("rejects a tampered signature", () => {
    const provider = build();
    const razorpayOrderId = "order_test_1";
    const razorpayPaymentId = "pay_test_1";
    const signature = createHmac("sha256", TEST_KEY_SECRET)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest("hex");

    // Flip one nibble of the signature — must be rejected.
    const tampered = signature.slice(0, -1) + (signature.at(-1) === "0" ? "1" : "0");
    expect(
      provider.verifyCheckoutSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: tampered,
      }),
    ).toBe(false);
  });

  it("rejects a signature signed with the wrong key", () => {
    const provider = build();
    const razorpayOrderId = "order_test_1";
    const razorpayPaymentId = "pay_test_1";
    const wrongKey = createHmac("sha256", "definitely_not_the_secret")
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest("hex");
    expect(
      provider.verifyCheckoutSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: wrongKey,
      }),
    ).toBe(false);
  });

  it("rejects a signature signed over a different order_id", () => {
    const provider = build();
    const signature = createHmac("sha256", TEST_KEY_SECRET)
      .update("order_different|pay_test_1")
      .digest("hex");
    expect(
      provider.verifyCheckoutSignature({
        razorpayOrderId: "order_test_1",
        razorpayPaymentId: "pay_test_1",
        razorpaySignature: signature,
      }),
    ).toBe(false);
  });
});

describe("RazorpayProvider.webhookHandler", () => {
  function signBody(body: string) {
    return createHmac("sha256", TEST_WEBHOOK_SECRET).update(body).digest("hex");
  }

  it("verifies + parses a payment.captured event", async () => {
    const provider = build();
    const body = JSON.stringify({
      entity: "event",
      account_id: "acc_test",
      event: "payment.captured",
      contains: ["payment"],
      payload: {
        payment: {
          entity: {
            id: "pay_xyz",
            order_id: "order_abc",
            amount: 300_00,
            currency: "USD",
            status: "captured",
          },
        },
      },
      created_at: 1_700_000_000,
    });
    const result = await provider.webhookHandler({
      rawBody: body,
      signatureHeader: signBody(body),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.event.type).toBe("payment_intent.succeeded");
      expect(result.event.intentId).toBe("order_abc");
      expect(result.event.amountMinor).toBe(300_00);
      expect(result.event.currency).toBe("USD");
      expect(result.event.metadata?.razorpay_payment_id).toBe("pay_xyz");
    }
  });

  it("rejects a body whose signature header doesn't match", async () => {
    const provider = build();
    const body = JSON.stringify({ entity: "event", event: "payment.captured", payload: {} });
    // Signature for a different body.
    const wrongSig = signBody(`${body}-tamper`);
    const result = await provider.webhookHandler({
      rawBody: body,
      signatureHeader: wrongSig,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("bad_signature");
  });

  it("rejects when the signature header is missing", async () => {
    const provider = build();
    const body = JSON.stringify({ entity: "event", event: "payment.captured", payload: {} });
    const result = await provider.webhookHandler({ rawBody: body, signatureHeader: null });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("bad_signature");
  });

  it("rejects an empty body even with a valid-looking signature", async () => {
    const provider = build();
    const result = await provider.webhookHandler({
      rawBody: "",
      signatureHeader: signBody(""),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("malformed");
  });

  it("rejects a body that isn't valid JSON", async () => {
    const provider = build();
    const body = "not-json-at-all";
    const result = await provider.webhookHandler({
      rawBody: body,
      signatureHeader: signBody(body),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("malformed");
  });

  it("treats refund.processed as malformed today (handled in P4.C056-060)", async () => {
    const provider = build();
    const body = JSON.stringify({
      entity: "event",
      account_id: "acc_test",
      event: "refund.processed",
      contains: ["refund"],
      payload: {
        refund: {
          entity: { id: "rfnd_1", payment_id: "pay_x", amount: 100, status: "processed" },
        },
      },
      created_at: 1_700_000_000,
    });
    const result = await provider.webhookHandler({
      rawBody: body,
      signatureHeader: signBody(body),
    });
    expect(result.ok).toBe(false);
  });
});

describe("RazorpayProvider.confirmIntent", () => {
  it("throws — confirmation is client-side via the hosted Checkout widget", async () => {
    const provider = build();
    await expect(() =>
      provider.confirmIntent({
        intentId: "order_x",
        clientSecret: "haat_x",
        method: { kind: "wallet", wallet: "google_pay" },
      }),
    ).rejects.toThrow(/verifyCheckoutSignature/);
  });
});

describe("mapRazorpayEvent", () => {
  it("returns null when the payment payload is missing", () => {
    const mapped = mapRazorpayEvent({
      entity: "event",
      account_id: "acc",
      event: "payment.captured",
      contains: ["payment"],
      // biome-ignore lint/suspicious/noExplicitAny: deliberately malformed for test
      payload: {} as any,
      created_at: 0,
    });
    expect(mapped).toBeNull();
  });
});

describe("safeStringEqual", () => {
  it("returns true on equal strings", () => {
    expect(safeStringEqual("abc", "abc")).toBe(true);
  });
  it("returns false on different lengths without throwing", () => {
    expect(safeStringEqual("abc", "abcd")).toBe(false);
  });
  it("returns false on equal-length different content", () => {
    expect(safeStringEqual("abc", "abd")).toBe(false);
  });
});
