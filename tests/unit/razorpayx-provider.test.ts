/**
 * RazorpayXPayoutProvider unit tests — Plan P4.C025.
 *
 * Same coverage shape as the Razorpay/Stripe/PayPal payment suites:
 * pure helpers (request body, event mapper, signature compare) +
 * provider methods stubbed at the fetch boundary.
 */

import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { MockPayoutProvider, simulatePayoutProcessed } from "@/lib/integrations/payouts/mock";
import {
  mapRazorpayXEvent,
  RazorpayXPayoutProvider,
  razorpayxPayoutRequestBody,
  safeStringEqual,
} from "@/lib/integrations/payouts/razorpayx";

const ACCOUNT_NUMBER = "1234567890";
const KEY_ID = "rzp_test_x";
const KEY_SECRET = "secret_x";
const WEBHOOK_SECRET = "wh_x";

function build(fetchImpl?: typeof fetch) {
  return new RazorpayXPayoutProvider({
    accountNumber: ACCOUNT_NUMBER,
    keyId: KEY_ID,
    keySecret: KEY_SECRET,
    webhookSecret: WEBHOOK_SECRET,
    fetchImpl,
  });
}

function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

describe("razorpayxPayoutRequestBody", () => {
  it("uses IMPS for amounts below ₹2 lakh", () => {
    const body = razorpayxPayoutRequestBody({
      accountNumber: "ACC",
      fundAccountId: "fa_x",
      amountInrPaise: 100_00, // ₹100
      narration: "n",
    });
    expect(body.mode).toBe("IMPS");
  });

  it("switches to NEFT at ₹2 lakh", () => {
    const body = razorpayxPayoutRequestBody({
      accountNumber: "ACC",
      fundAccountId: "fa_x",
      amountInrPaise: 200_000_00, // ₹2,00,000
      narration: "n",
    });
    expect(body.mode).toBe("NEFT");
  });

  it("enables queue_if_low_balance to soften top-up gaps", () => {
    const body = razorpayxPayoutRequestBody({
      accountNumber: "ACC",
      fundAccountId: "fa_x",
      amountInrPaise: 1,
      narration: "n",
    });
    expect(body.queue_if_low_balance).toBe(true);
  });

  it("truncates narration to RazorpayX's 30-char limit", () => {
    const body = razorpayxPayoutRequestBody({
      accountNumber: "ACC",
      fundAccountId: "fa_x",
      amountInrPaise: 1,
      narration: "haat very long narration description text here",
    });
    expect(body.narration.length).toBeLessThanOrEqual(30);
  });
});

describe("RazorpayXPayoutProvider.createPayout", () => {
  it("posts to /v1/payouts with idempotency header + returns processing", async () => {
    let receivedHeaders: Record<string, string> | null = null;
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = urlOf(input);
      receivedHeaders = init?.headers as Record<string, string>;
      expect(url).toContain("/v1/payouts");
      return new Response(JSON.stringify({ id: "pout_test_1", status: "processing" }), {
        status: 200,
      });
    });
    const provider = build(fetchImpl);
    const result = await provider.createPayout({
      fundAccountId: "fa_1",
      amountInrPaise: 100_00,
      idempotencyKey: "haat_payout_uuid_1",
      narration: "test",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.providerPayoutId).toBe("pout_test_1");
      expect(result.status).toBe("processing");
    }
    expect(receivedHeaders!["X-Payout-Idempotency"]).toBe("haat_payout_uuid_1");
  });

  it("maps 400 with fund_account body to invalid_fund_account", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("Bad request: fund_account doesn't exist", { status: 400 }),
    );
    const provider = build(fetchImpl);
    const result = await provider.createPayout({
      fundAccountId: "fa_bad",
      amountInrPaise: 100,
      idempotencyKey: "k",
      narration: "n",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("invalid_fund_account");
  });

  it("maps 400 with balance body to insufficient_balance", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("Insufficient balance in account", { status: 400 }),
    );
    const provider = build(fetchImpl);
    const result = await provider.createPayout({
      fundAccountId: "fa_1",
      amountInrPaise: 100,
      idempotencyKey: "k",
      narration: "n",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("insufficient_balance");
  });

  it("maps 409 to duplicate_idempotency", async () => {
    const fetchImpl = vi.fn(async () => new Response("conflict", { status: 409 }));
    const provider = build(fetchImpl);
    const result = await provider.createPayout({
      fundAccountId: "fa_1",
      amountInrPaise: 100,
      idempotencyKey: "k",
      narration: "n",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("duplicate_idempotency");
  });
});

describe("RazorpayXPayoutProvider.verifyFundAccount", () => {
  it("returns ok when active fund account exists", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ id: "fa_1", active: true, account_type: "bank_account" }), {
          status: 200,
        }),
    );
    const provider = build(fetchImpl);
    const result = await provider.verifyFundAccount("fa_1");
    expect(result.ok).toBe(true);
  });

  it("returns not-found message on 404", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 404 }));
    const provider = build(fetchImpl);
    const result = await provider.verifyFundAccount("fa_missing");
    expect(result.ok).toBe(false);
    expect(result.message).toContain("not found");
  });

  it("rejects inactive fund accounts", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ id: "fa_1", active: false, account_type: "bank_account" }), {
          status: 200,
        }),
    );
    const provider = build(fetchImpl);
    const result = await provider.verifyFundAccount("fa_1");
    expect(result.ok).toBe(false);
    expect(result.message).toContain("inactive");
  });
});

describe("RazorpayXPayoutProvider.webhookHandler", () => {
  function signBody(body: string) {
    return createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex");
  }

  it("verifies + maps a payout.processed event", async () => {
    const provider = build();
    const body = JSON.stringify({
      entity: "event",
      account_id: "acc_x",
      event: "payout.processed",
      contains: ["payout"],
      payload: {
        payout: {
          entity: { id: "pout_x", entity: "payout", status: "processed", utr: "UTR123" },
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
      expect(result.event.type).toBe("payout.processed");
      if (result.event.type === "payout.processed") {
        expect(result.event.providerPayoutId).toBe("pout_x");
        expect(result.event.utr).toBe("UTR123");
      }
    }
  });

  it("maps payout.failed", async () => {
    const provider = build();
    const body = JSON.stringify({
      entity: "event",
      account_id: "acc_x",
      event: "payout.failed",
      contains: ["payout"],
      payload: {
        payout: {
          entity: {
            id: "pout_x",
            entity: "payout",
            status: "failed",
            failure_reason: "bad_account",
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
    if (result.ok && result.event.type === "payout.failed") {
      expect(result.event.reason).toBe("bad_account");
    }
  });

  it("maps payout.reversed", async () => {
    const provider = build();
    const body = JSON.stringify({
      entity: "event",
      account_id: "acc_x",
      event: "payout.reversed",
      contains: ["payout"],
      payload: {
        payout: { entity: { id: "pout_x", entity: "payout", status: "reversed", utr: "UTR_R" } },
      },
      created_at: 1_700_000_000,
    });
    const result = await provider.webhookHandler({
      rawBody: body,
      signatureHeader: signBody(body),
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.event.type).toBe("payout.reversed");
  });

  it("rejects a bad signature", async () => {
    const provider = build();
    const body = JSON.stringify({ entity: "event", event: "payout.processed", payload: {} });
    const result = await provider.webhookHandler({ rawBody: body, signatureHeader: "wrong" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("bad_signature");
  });

  it("rejects when signature header is missing", async () => {
    const provider = build();
    const body = '{"entity":"event"}';
    const result = await provider.webhookHandler({ rawBody: body, signatureHeader: null });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("bad_signature");
  });

  it("rejects malformed JSON", async () => {
    const provider = build();
    const result = await provider.webhookHandler({
      rawBody: "not-json",
      signatureHeader: signBody("not-json"),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("malformed");
  });
});

describe("mapRazorpayXEvent", () => {
  it("returns null when payload.payout.entity is missing", () => {
    expect(
      mapRazorpayXEvent({
        entity: "event",
        account_id: "x",
        event: "payout.processed",
        contains: ["payout"],
        payload: {},
        created_at: 0,
      }),
    ).toBeNull();
  });

  it("returns null for unknown event types", () => {
    expect(
      mapRazorpayXEvent({
        entity: "event",
        account_id: "x",
        event: "payout.queued",
        contains: ["payout"],
        payload: {
          payout: { entity: { id: "p", entity: "payout", status: "queued" } },
        },
        created_at: 0,
      }),
    ).toBeNull();
  });

  it("returns null for payout.processed without a UTR (incomplete event)", () => {
    expect(
      mapRazorpayXEvent({
        entity: "event",
        account_id: "x",
        event: "payout.processed",
        contains: ["payout"],
        payload: {
          payout: { entity: { id: "p", entity: "payout", status: "processed" } },
        },
        created_at: 0,
      }),
    ).toBeNull();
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

describe("MockPayoutProvider", () => {
  it("createPayout returns processing with a synthetic id", async () => {
    const provider = new MockPayoutProvider();
    const result = await provider.createPayout({
      fundAccountId: "fa_x",
      amountInrPaise: 100_00,
      idempotencyKey: "k",
      narration: "n",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.status).toBe("processing");
      expect(result.providerPayoutId.startsWith("pout_mock_")).toBe(true);
    }
  });

  it("verifyFundAccount rejects ids that don't start with fa_", async () => {
    const provider = new MockPayoutProvider();
    const result = await provider.verifyFundAccount("not_a_fa");
    expect(result.ok).toBe(false);
  });

  it("simulatePayoutProcessed produces a valid webhook event", () => {
    const event = simulatePayoutProcessed("pout_mock_x");
    expect(event.type).toBe("payout.processed");
    if (event.type === "payout.processed") {
      expect(event.providerPayoutId).toBe("pout_mock_x");
      expect(event.utr.startsWith("UTR")).toBe(true);
    }
  });
});
