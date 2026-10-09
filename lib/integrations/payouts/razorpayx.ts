/**
 * RazorpayXPayoutProvider — Build Spec §15, Plan P4.C022.
 *
 * Wires RazorpayX (live + test mode) behind the PayoutProvider seam.
 * Same architectural shape as the payment-side RazorpayProvider:
 * pure helpers co-located + exported for tests; an env-bound factory
 * lives in the sibling file so this module stays free of @/lib/env
 * imports.
 *
 * RazorpayX API surface (only the bits we touch):
 *
 *   POST /v1/payouts        → create a payout from a virtual account
 *                             to a verified fund_account. Returns
 *                             {id, status, …}. Idempotency: a
 *                             `X-Payout-Idempotency` header guarantees
 *                             the same key never produces two payouts.
 *   GET  /v1/fund_accounts/{id} → pre-flight verification.
 *   webhook                 → signed with HMAC-SHA256 over the raw
 *                             body using the webhook secret; same
 *                             format as the payments-side Razorpay
 *                             webhook so we can reuse the verify
 *                             helper here.
 *
 * Mode: RazorpayX uses the SAME API host for test + live. Mode is
 * implicit in which key id (rzp_test_… vs rzp_live_…) is in use —
 * no env switch needed.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  CreatePayoutInput,
  CreatePayoutResult,
  PayoutProvider,
  PayoutWebhookEvent,
  PayoutWebhookVerification,
  RegisterBankAccountInput,
  RegisterBankAccountResult,
} from "./types";

const RAZORPAYX_BASE_URL = "https://api.razorpay.com";

type RazorpayXPayout = {
  id: string;
  entity: "payout";
  status: "queued" | "pending" | "rejected" | "processing" | "processed" | "cancelled" | "reversed";
  utr?: string;
  failure_reason?: string;
};

type RazorpayXFundAccount = {
  id: string;
  active: boolean;
  account_type: string;
  contact_id: string;
};

type RazorpayXWebhookEvent = {
  entity: "event";
  account_id: string;
  event: string;
  contains: string[];
  payload: {
    payout?: { entity: RazorpayXPayout };
  };
  created_at: number;
};

export class RazorpayXPayoutProvider implements PayoutProvider {
  readonly name = "razorpayx" as const;

  constructor(
    private readonly opts: {
      accountNumber: string;
      keyId: string;
      keySecret: string;
      webhookSecret: string;
      fetchImpl?: typeof fetch;
    },
  ) {}

  async createPayout(input: CreatePayoutInput): Promise<CreatePayoutResult> {
    const f = this.opts.fetchImpl ?? fetch;
    const body = razorpayxPayoutRequestBody({
      accountNumber: this.opts.accountNumber,
      fundAccountId: input.fundAccountId,
      amountInrPaise: input.amountInrPaise,
      narration: input.narration,
    });
    const res = await f(`${RAZORPAYX_BASE_URL}/v1/payouts`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: basicAuth(this.opts.keyId, this.opts.keySecret),
        // The idempotency header tells RazorpayX to deduplicate this
        // payout creation if the request lands twice (network blip,
        // retry, etc.). The key is haat's payouts.id — globally
        // unique per row.
        "X-Payout-Idempotency": input.idempotencyKey,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      if (res.status === 400 && text.includes("fund_account")) {
        return {
          ok: false,
          reason: "invalid_fund_account",
          message: text,
        };
      }
      if (res.status === 400 && text.includes("balance")) {
        return { ok: false, reason: "insufficient_balance", message: text };
      }
      // RazorpayX returns 409 for idempotency-key collisions where the
      // same key was used with different params. We surface this
      // distinct from "valid retry" so ops can investigate.
      if (res.status === 409) {
        return { ok: false, reason: "duplicate_idempotency", message: text };
      }
      return {
        ok: false,
        reason: "provider_error",
        message: `RazorpayX payout failed (${res.status}): ${text || res.statusText}`,
      };
    }

    const payout = (await res.json()) as RazorpayXPayout;
    return {
      ok: true,
      providerPayoutId: payout.id,
      // RazorpayX's "queued" / "pending" / "processing" all map to our
      // single "processing" — the seller doesn't care about the
      // sub-state, they care about "money on the way".
      status: "processing",
    };
  }

  /**
   * Contact + bank fund account, created once per seller. RazorpayX
   * de-duplicates fund accounts with identical bank details under the same
   * contact (it returns the existing one), so a retry after a timeout can't
   * mint duplicates.
   *
   *   POST /v1/contacts       { name, email, contact, type, reference_id }
   *   POST /v1/fund_accounts  { contact_id, account_type: "bank_account",
   *                             bank_account: { name, ifsc, account_number } }
   */
  async registerBankAccount(input: RegisterBankAccountInput): Promise<RegisterBankAccountResult> {
    const f = this.opts.fetchImpl ?? fetch;
    const auth = basicAuth(this.opts.keyId, this.opts.keySecret);

    let contactId = input.existingContactId ?? null;
    if (!contactId) {
      const res = await f(`${RAZORPAYX_BASE_URL}/v1/contacts`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: auth },
        body: JSON.stringify({
          name: input.contactName.slice(0, 50),
          email: input.email ?? undefined,
          contact: input.phone ?? undefined,
          type: "vendor",
          reference_id: input.sellerId,
        }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return {
          ok: false,
          reason: "provider_error",
          message: `RazorpayX contact creation failed (${res.status}): ${text || res.statusText}`,
        };
      }
      contactId = ((await res.json()) as { id: string }).id;
    }

    const res = await f(`${RAZORPAYX_BASE_URL}/v1/fund_accounts`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: auth },
      body: JSON.stringify({
        contact_id: contactId,
        account_type: "bank_account",
        bank_account: {
          name: input.accountHolderName.slice(0, 120),
          ifsc: input.ifsc,
          account_number: input.accountNumber,
        },
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        reason: res.status === 400 ? "invalid_bank_details" : "provider_error",
        message: `RazorpayX fund account creation failed (${res.status}): ${text || res.statusText}`,
      };
    }
    const fa = (await res.json()) as RazorpayXFundAccount;
    return { ok: true, contactId, fundAccountId: fa.id };
  }

  async verifyFundAccount(fundAccountId: string): Promise<{ ok: boolean; message: string }> {
    const f = this.opts.fetchImpl ?? fetch;
    const res = await f(`${RAZORPAYX_BASE_URL}/v1/fund_accounts/${fundAccountId}`, {
      method: "GET",
      headers: { authorization: basicAuth(this.opts.keyId, this.opts.keySecret) },
    });
    if (!res.ok) {
      return {
        ok: false,
        message:
          res.status === 404 ? "Fund account not found." : `RazorpayX returned ${res.status}.`,
      };
    }
    const fa = (await res.json()) as RazorpayXFundAccount;
    if (!fa.active) {
      return { ok: false, message: "Fund account is inactive — seller must re-verify." };
    }
    return { ok: true, message: "Verified." };
  }

  async webhookHandler(input: {
    rawBody: string;
    signatureHeader: string | null;
  }): Promise<PayoutWebhookVerification> {
    if (!input.rawBody) return { ok: false, reason: "malformed" };
    if (!input.signatureHeader) return { ok: false, reason: "bad_signature" };

    const expected = createHmac("sha256", this.opts.webhookSecret)
      .update(input.rawBody)
      .digest("hex");
    if (!safeStringEqual(expected, input.signatureHeader)) {
      return { ok: false, reason: "bad_signature" };
    }

    let parsed: RazorpayXWebhookEvent;
    try {
      parsed = JSON.parse(input.rawBody) as RazorpayXWebhookEvent;
    } catch {
      return { ok: false, reason: "malformed" };
    }
    if (parsed.entity !== "event") return { ok: false, reason: "malformed" };

    const mapped = mapRazorpayXEvent(parsed);
    if (!mapped) return { ok: false, reason: "malformed" };
    return { ok: true, event: mapped };
  }
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

/** Build the body for POST /v1/payouts. */
export function razorpayxPayoutRequestBody(input: {
  accountNumber: string;
  fundAccountId: string;
  amountInrPaise: number;
  narration: string;
}): {
  account_number: string;
  fund_account_id: string;
  amount: number;
  currency: "INR";
  mode: "IMPS" | "NEFT";
  purpose: "payout";
  queue_if_low_balance: true;
  narration: string;
} {
  return {
    account_number: input.accountNumber,
    fund_account_id: input.fundAccountId,
    amount: input.amountInrPaise,
    currency: "INR",
    // IMPS for < ₹2L (instant); NEFT for ≥ ₹2L (cheaper but batched
    // by RBI). 200000 INR = 20_000_000 paise.
    mode: input.amountInrPaise < 20_000_000 ? "IMPS" : "NEFT",
    purpose: "payout",
    // If the virtual account is low on balance, RazorpayX queues the
    // payout for retry instead of rejecting outright. Better seller
    // experience than a hard failure during a top-up gap.
    queue_if_low_balance: true,
    // Statement narration — ≤ 30 chars per RazorpayX spec. We truncate
    // to be safe.
    narration: input.narration.slice(0, 30),
  };
}

/** Map a RazorpayX event to the canonical PayoutWebhookEvent shape. */
export function mapRazorpayXEvent(event: RazorpayXWebhookEvent): PayoutWebhookEvent | null {
  const payout = event.payload.payout?.entity;
  if (!payout) return null;

  if (event.event === "payout.processed") {
    if (!payout.utr) return null;
    return { type: "payout.processed", providerPayoutId: payout.id, utr: payout.utr };
  }
  if (event.event === "payout.reversed") {
    return {
      type: "payout.reversed",
      providerPayoutId: payout.id,
      utr: payout.utr ?? "",
      message: payout.failure_reason ?? "Payout reversed by destination bank.",
    };
  }
  if (event.event === "payout.failed" || event.event === "payout.rejected") {
    return {
      type: "payout.failed",
      providerPayoutId: payout.id,
      reason: payout.failure_reason ?? "unknown",
      message: payout.failure_reason ?? "Payout failed at the bank.",
    };
  }
  return null;
}

export function safeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function basicAuth(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
}
