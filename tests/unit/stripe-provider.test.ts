/**
 * StripeProvider unit tests — Plan P4.C010.
 *
 * Same coverage pattern as the Razorpay suite: pure helpers, signature
 * math, and the event-shape translator. The full hosted-checkout flow
 * against real test-mode keys is gated on the user wiring credentials
 * per docs/runbooks/payment-providers.md.
 */

import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  mapStripeEvent,
  parseStripeSignatureHeader,
  StripeProvider,
  safeStringEqual,
  stripePaymentIntentRequestBody,
  verifyStripeSignature,
} from "@/lib/integrations/payment/stripe";

const TEST_SECRET_KEY = "sk_test_dummy_secret_key_value";
const TEST_WEBHOOK_SECRET = "whsec_dummy_webhook_secret";

function build(opts?: { now?: number }) {
  return new StripeProvider({
    secretKey: TEST_SECRET_KEY,
    webhookSecret: TEST_WEBHOOK_SECRET,
    now: opts?.now ? () => opts.now! : undefined,
  });
}

describe("stripePaymentIntentRequestBody", () => {
  it("encodes amount + currency in form-url-encoded body", () => {
    const params = stripePaymentIntentRequestBody({
      amountMinor: 300_00,
      currency: "USD",
    });
    expect(params.get("amount")).toBe("30000");
    expect(params.get("currency")).toBe("usd");
  });

  it("lowercases the currency code (Stripe convention)", () => {
    const params = stripePaymentIntentRequestBody({
      amountMinor: 1,
      currency: "EUR",
    });
    expect(params.get("currency")).toBe("eur");
  });

  it("turns on automatic_payment_methods so wallets surface", () => {
    const params = stripePaymentIntentRequestBody({
      amountMinor: 1,
      currency: "USD",
    });
    expect(params.get("automatic_payment_methods[enabled]")).toBe("true");
  });

  it("truncates statement_descriptor to Stripe's 22-char limit", () => {
    const params = stripePaymentIntentRequestBody({
      amountMinor: 1,
      currency: "USD",
      statementDescriptor: "haat very long descriptor not allowed by stripe",
    });
    expect(params.get("statement_descriptor")?.length).toBeLessThanOrEqual(22);
  });

  it("threads metadata through with bracket notation", () => {
    const params = stripePaymentIntentRequestBody({
      amountMinor: 1,
      currency: "USD",
      metadata: { buyer_email: "a@b.c", ship_to_country: "DE" },
    });
    expect(params.get("metadata[buyer_email]")).toBe("a@b.c");
    expect(params.get("metadata[ship_to_country]")).toBe("DE");
  });
});

describe("parseStripeSignatureHeader", () => {
  it("extracts the timestamp + v1 signatures", () => {
    const parsed = parseStripeSignatureHeader("t=1234567890,v1=abc,v1=def,v0=ignored");
    expect(parsed.timestamp).toBe(1234567890);
    expect(parsed.v1Signatures).toEqual(["abc", "def"]);
  });

  it("returns null timestamp when t= is missing", () => {
    const parsed = parseStripeSignatureHeader("v1=abc");
    expect(parsed.timestamp).toBeNull();
  });

  it("returns null timestamp when t= is non-numeric", () => {
    const parsed = parseStripeSignatureHeader("t=not-a-number,v1=abc");
    expect(parsed.timestamp).toBeNull();
  });
});

describe("verifyStripeSignature", () => {
  function signedHeader(body: string, timestamp: number, secret = TEST_WEBHOOK_SECRET): string {
    const sig = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
    return `t=${timestamp},v1=${sig}`;
  }

  it("returns ok on a valid signature within the tolerance window", () => {
    const body = '{"id":"evt_1","object":"event"}';
    const now = 1_700_000_000;
    const result = verifyStripeSignature({
      rawBody: body,
      signatureHeader: signedHeader(body, now),
      webhookSecret: TEST_WEBHOOK_SECRET,
      now,
    });
    expect(result).toBe("ok");
  });

  it("returns stale when the timestamp is older than 5 minutes", () => {
    const body = '{"id":"evt_1","object":"event"}';
    const sixMinutesAgo = 1_700_000_000;
    const now = sixMinutesAgo + 6 * 60;
    const result = verifyStripeSignature({
      rawBody: body,
      signatureHeader: signedHeader(body, sixMinutesAgo),
      webhookSecret: TEST_WEBHOOK_SECRET,
      now,
    });
    expect(result).toBe("stale");
  });

  it("returns bad_signature when v1 was signed with a different secret", () => {
    const body = '{"id":"evt_1","object":"event"}';
    const now = 1_700_000_000;
    const result = verifyStripeSignature({
      rawBody: body,
      signatureHeader: signedHeader(body, now, "definitely_not_the_secret"),
      webhookSecret: TEST_WEBHOOK_SECRET,
      now,
    });
    expect(result).toBe("bad_signature");
  });

  it("returns bad_signature when v1 was signed over a different body", () => {
    const now = 1_700_000_000;
    const sig = createHmac("sha256", TEST_WEBHOOK_SECRET)
      .update(`${now}.original-body`)
      .digest("hex");
    const result = verifyStripeSignature({
      rawBody: "tampered-body",
      signatureHeader: `t=${now},v1=${sig}`,
      webhookSecret: TEST_WEBHOOK_SECRET,
      now,
    });
    expect(result).toBe("bad_signature");
  });

  it("accepts the second v1 when the first is invalid (key-rotation scenario)", () => {
    const body = '{"id":"evt_1","object":"event"}';
    const now = 1_700_000_000;
    const goodSig = createHmac("sha256", TEST_WEBHOOK_SECRET)
      .update(`${now}.${body}`)
      .digest("hex");
    // Header carries an invalid v1 first, then the valid one.
    const header = `t=${now},v1=deadbeef,v1=${goodSig}`;
    const result = verifyStripeSignature({
      rawBody: body,
      signatureHeader: header,
      webhookSecret: TEST_WEBHOOK_SECRET,
      now,
    });
    expect(result).toBe("ok");
  });

  it("returns bad_signature when no v1 signatures are present", () => {
    const result = verifyStripeSignature({
      rawBody: "anything",
      signatureHeader: "t=1700000000",
      webhookSecret: TEST_WEBHOOK_SECRET,
      now: 1_700_000_000,
    });
    expect(result).toBe("bad_signature");
  });
});

describe("StripeProvider.webhookHandler", () => {
  function signBody(body: string, timestamp: number) {
    const sig = createHmac("sha256", TEST_WEBHOOK_SECRET)
      .update(`${timestamp}.${body}`)
      .digest("hex");
    return `t=${timestamp},v1=${sig}`;
  }

  it("verifies + maps a payment_intent.succeeded event", async () => {
    const now = 1_700_000_000;
    const provider = build({ now });
    const body = JSON.stringify({
      id: "evt_1",
      object: "event",
      type: "payment_intent.succeeded",
      data: {
        object: {
          id: "pi_test_1",
          amount: 300_00,
          currency: "usd",
          status: "succeeded",
        },
      },
      created: now,
    });
    const result = await provider.webhookHandler({
      rawBody: body,
      signatureHeader: signBody(body, now),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.event.type).toBe("payment_intent.succeeded");
      expect(result.event.intentId).toBe("pi_test_1");
      expect(result.event.amountMinor).toBe(300_00);
      // Currency is uppercased to match haat's canonical form.
      expect(result.event.currency).toBe("USD");
    }
  });

  it("maps payment_intent.payment_failed", async () => {
    const now = 1_700_000_000;
    const provider = build({ now });
    const body = JSON.stringify({
      id: "evt_2",
      object: "event",
      type: "payment_intent.payment_failed",
      data: {
        object: { id: "pi_test_2", amount: 100, currency: "eur", status: "failed" },
      },
      created: now,
    });
    const result = await provider.webhookHandler({
      rawBody: body,
      signatureHeader: signBody(body, now),
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.event.type).toBe("payment_intent.payment_failed");
  });

  it("rejects events older than the replay tolerance", async () => {
    const now = 1_700_000_000;
    const provider = build({ now });
    const old = now - 600; // 10 min ago
    const body = JSON.stringify({
      id: "evt_3",
      object: "event",
      type: "payment_intent.succeeded",
      data: { object: { id: "pi_x", amount: 1, currency: "usd" } },
      created: old,
    });
    const result = await provider.webhookHandler({
      rawBody: body,
      signatureHeader: signBody(body, old),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("stale");
  });

  it("rejects events without a signature header", async () => {
    const provider = build({ now: 1_700_000_000 });
    const result = await provider.webhookHandler({ rawBody: '{"x":1}', signatureHeader: null });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("bad_signature");
  });

  it("rejects malformed JSON", async () => {
    const now = 1_700_000_000;
    const provider = build({ now });
    const result = await provider.webhookHandler({
      rawBody: "not-json",
      signatureHeader: signBody("not-json", now),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("malformed");
  });
});

describe("StripeProvider.confirmIntent", () => {
  it("throws — Stripe confirms client-side via Stripe Elements", async () => {
    const provider = build();
    await expect(() =>
      provider.confirmIntent({
        intentId: "pi_x",
        clientSecret: "pi_x_secret",
        method: { kind: "wallet", wallet: "apple_pay" },
      }),
    ).rejects.toThrow(/client-side via Stripe Elements/);
  });
});

describe("mapStripeEvent", () => {
  it("returns null when the data.object id is missing", () => {
    const mapped = mapStripeEvent({
      id: "evt_x",
      object: "event",
      type: "payment_intent.succeeded",
      // biome-ignore lint/suspicious/noExplicitAny: deliberately malformed for test
      data: { object: {} as any },
      created: 0,
    });
    expect(mapped).toBeNull();
  });

  it("ignores unknown event types", () => {
    const mapped = mapStripeEvent({
      id: "evt_x",
      object: "event",
      type: "charge.succeeded",
      data: { object: { id: "ch_x", amount: 1, currency: "usd" } },
      created: 0,
    });
    expect(mapped).toBeNull();
  });
});

describe("safeStringEqual", () => {
  it("returns false on length mismatch without throwing", () => {
    expect(safeStringEqual("a", "ab")).toBe(false);
  });
  it("returns true on identical strings", () => {
    expect(safeStringEqual("abc", "abc")).toBe(true);
  });
});
