/**
 * MockPayoutProvider — stand-in for RazorpayX so the daily batch job
 * + the seller payouts page can be exercised end-to-end in dev / CI
 * without a real RazorpayX account.
 *
 * Behaviour rules (deterministic where it matters):
 *   • createPayout — always returns processing with a synthetic
 *     pout_mock_… id; 200–600ms latency.
 *   • verifyFundAccount — accepts ids that start with "fa_" (the
 *     RazorpayX format); rejects anything else as not_found.
 *   • webhookHandler — accepts any signature (no secret); parses the
 *     same canonical event shape RazorpayX's webhook emits.
 *
 * A separate ops helper (`simulatePayoutProcessed`) in this module
 * lets local dev advance a payout to paid via curl/admin tooling
 * without waiting for the imaginary webhook.
 */

import { randomUUID } from "node:crypto";
import type {
  CreatePayoutInput,
  CreatePayoutResult,
  PayoutProvider,
  PayoutWebhookEvent,
  PayoutWebhookVerification,
  RegisterBankAccountInput,
  RegisterBankAccountResult,
} from "./types";

const SIMULATED_LATENCY_MS = [200, 600] as const;

export class MockPayoutProvider implements PayoutProvider {
  readonly name = "mock" as const;

  async createPayout(_input: CreatePayoutInput): Promise<CreatePayoutResult> {
    await jitter();
    return {
      ok: true,
      providerPayoutId: `pout_mock_${randomUUID().replace(/-/g, "").slice(0, 24)}`,
      status: "processing",
    };
  }

  async registerBankAccount(input: RegisterBankAccountInput): Promise<RegisterBankAccountResult> {
    await jitter();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(input.ifsc) || !/^\d{6,18}$/.test(input.accountNumber)) {
      return {
        ok: false,
        reason: "invalid_bank_details",
        message: "IFSC or account number looks wrong.",
      };
    }
    const tail = randomUUID().replace(/-/g, "").slice(0, 14);
    return {
      ok: true,
      contactId: input.existingContactId ?? `cont_mock_${tail}`,
      fundAccountId: `fa_mock_${tail}`,
    };
  }

  async verifyFundAccount(fundAccountId: string): Promise<{ ok: boolean; message: string }> {
    await jitter();
    if (!fundAccountId.startsWith("fa_")) {
      return { ok: false, message: "Fund account id must start with 'fa_'." };
    }
    return { ok: true, message: "Verified (mock)." };
  }

  async webhookHandler(input: {
    rawBody: string;
    signatureHeader: string | null;
  }): Promise<PayoutWebhookVerification> {
    if (!input.rawBody) return { ok: false, reason: "malformed" };
    try {
      const parsed = JSON.parse(input.rawBody) as PayoutWebhookEvent;
      if (
        parsed.type === "payout.processed" ||
        parsed.type === "payout.failed" ||
        parsed.type === "payout.reversed"
      ) {
        return { ok: true, event: parsed };
      }
      return { ok: false, reason: "malformed" };
    } catch {
      return { ok: false, reason: "malformed" };
    }
  }
}

/**
 * Ops helper for dev: build the JSON body the mock webhook handler
 * expects for a "this payout settled" event. Pair with a curl POST
 * to `/api/v1/webhooks/razorpayx`:
 *
 *   curl -X POST -H 'content-type: application/json' \
 *        -d "$(node -e \"console.log(JSON.stringify(require('./mock').simulatePayoutProcessed('pout_mock_xxx')))\")" \
 *        localhost:3000/api/v1/webhooks/razorpayx
 */
export function simulatePayoutProcessed(providerPayoutId: string): PayoutWebhookEvent {
  return {
    type: "payout.processed",
    providerPayoutId,
    utr: `UTR${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`,
  };
}

async function jitter(): Promise<void> {
  const [lo, hi] = SIMULATED_LATENCY_MS;
  const ms = Math.floor(lo + Math.random() * (hi - lo));
  return new Promise((resolve) => setTimeout(resolve, ms));
}
