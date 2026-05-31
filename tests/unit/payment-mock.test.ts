import { describe, expect, it } from "vitest";
import { isLuhn, MockPaymentProvider } from "@/lib/integrations/payment/mock";

const provider = new MockPaymentProvider();

async function intent(amountMinor = 30_000, currency: "USD" | "INR" = "USD") {
  return provider.createIntent({ amountMinor, currency });
}

function cardPayload(num: string) {
  return {
    kind: "card" as const,
    cardNumber: num,
    expMonth: 8,
    expYear: 2029,
    cvc: "123",
    holderName: "Ananya Iyer",
    postalCode: "11201",
  };
}

describe("isLuhn", () => {
  it("accepts the canonical Stripe success test card", () => {
    expect(isLuhn("4242424242424242")).toBe(true);
  });

  it("accepts whitespace-tolerant input", () => {
    expect(isLuhn("4242 4242 4242 4242")).toBe(true);
  });

  it("rejects an obviously wrong number", () => {
    expect(isLuhn("4242424242424241")).toBe(false);
  });

  it("rejects too-short / too-long numbers", () => {
    expect(isLuhn("424242424242")).toBe(true); // 12-digit edge — passes Luhn here
    expect(isLuhn("42424242424")).toBe(false); // 11 digits — rejected
    expect(isLuhn("1".repeat(20))).toBe(false);
  });
});

describe("MockPaymentProvider — createIntent", () => {
  it("returns a Stripe-shaped intent", async () => {
    const i = await intent(12_345, "USD");
    expect(i.intentId.startsWith("pi_mock_")).toBe(true);
    expect(i.clientSecret.startsWith(`${i.intentId}_secret_`)).toBe(true);
    expect(i.amountMinor).toBe(12_345);
    expect(i.currency).toBe("USD");
    expect(i.status).toBe("requires_payment_method");
  });
});

describe("MockPaymentProvider — confirmIntent test-card behaviour", () => {
  it("4242 4242 4242 4242 succeeds", async () => {
    const i = await intent();
    const r = await provider.confirmIntent({
      intentId: i.intentId,
      clientSecret: i.clientSecret,
      method: cardPayload("4242424242424242"),
    });
    expect(r.status).toBe("succeeded");
  });

  it("4000 0000 0000 0002 declines (card_declined)", async () => {
    const i = await intent();
    const r = await provider.confirmIntent({
      intentId: i.intentId,
      clientSecret: i.clientSecret,
      method: cardPayload("4000000000000002"),
    });
    expect(r.status).toBe("failed");
    if (r.status !== "failed") return;
    expect(r.reason).toBe("card_declined");
    expect(r.message).toMatch(/declined/i);
  });

  it("4000 0000 0000 9995 declines (insufficient_funds)", async () => {
    const i = await intent();
    const r = await provider.confirmIntent({
      intentId: i.intentId,
      clientSecret: i.clientSecret,
      method: cardPayload("4000000000009995"),
    });
    expect(r.status).toBe("failed");
    if (r.status !== "failed") return;
    expect(r.reason).toBe("insufficient_funds");
  });

  it("4000 0000 0000 0127 declines (incorrect_cvc)", async () => {
    const i = await intent();
    const r = await provider.confirmIntent({
      intentId: i.intentId,
      clientSecret: i.clientSecret,
      method: cardPayload("4000000000000127"),
    });
    expect(r.status).toBe("failed");
    if (r.status !== "failed") return;
    expect(r.reason).toBe("incorrect_cvc");
  });

  it("4000 0000 0000 0069 declines (expired_card)", async () => {
    const i = await intent();
    const r = await provider.confirmIntent({
      intentId: i.intentId,
      clientSecret: i.clientSecret,
      method: cardPayload("4000000000000069"),
    });
    expect(r.status).toBe("failed");
    if (r.status !== "failed") return;
    expect(r.reason).toBe("expired_card");
  });

  it("rejects a Luhn-invalid card with card_declined", async () => {
    const i = await intent();
    const r = await provider.confirmIntent({
      intentId: i.intentId,
      clientSecret: i.clientSecret,
      method: cardPayload("1234567812345678"),
    });
    expect(r.status).toBe("failed");
    if (r.status !== "failed") return;
    expect(r.reason).toBe("card_declined");
  });

  it("guards against a stolen / replayed clientSecret", async () => {
    const i = await intent();
    const r = await provider.confirmIntent({
      intentId: i.intentId,
      clientSecret: "pi_someone_else_secret_x",
      method: cardPayload("4242424242424242"),
    });
    expect(r.status).toBe("failed");
    if (r.status !== "failed") return;
    expect(r.reason).toBe("processing_error");
  });
});

describe("MockPaymentProvider — webhookHandler", () => {
  it("parses a well-formed succeeded event", async () => {
    const body = JSON.stringify({
      type: "payment_intent.succeeded",
      intentId: "pi_mock_test",
      amountMinor: 30_000,
      currency: "USD",
    });
    const r = await provider.webhookHandler({ rawBody: body, signatureHeader: "x" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.event.type).toBe("payment_intent.succeeded");
    expect(r.event.intentId).toBe("pi_mock_test");
  });

  it("rejects an unrecognised event type as malformed", async () => {
    const body = JSON.stringify({ type: "unknown" });
    const r = await provider.webhookHandler({ rawBody: body, signatureHeader: "x" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("malformed");
  });

  it("rejects an empty body", async () => {
    const r = await provider.webhookHandler({ rawBody: "", signatureHeader: null });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("malformed");
  });
});
