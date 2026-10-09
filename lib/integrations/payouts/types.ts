/**
 * Payout provider seam — Build Spec §15, Plan P4.C022.
 *
 * Maps cleanly to RazorpayX (haat's primary), Wise, and any future
 * cross-border payout provider that accepts an account-id + amount
 * and returns an async UTR via webhook. The shape is INR-centric
 * because every haat seller settles in INR — the FX conversion
 * happens *before* this seam (see the batch job).
 *
 * Same Stripe-shaped lifecycle the PaymentProvider seam uses:
 *
 *   createPayout         → returns providerPayoutId immediately + status="processing"
 *   webhookHandler       → flips to paid + emits UTR, OR to failed with reason
 *   verifyFundAccount    → optional pre-flight (RazorpayX rejects payouts
 *                          to unverified fund accounts; mock always passes)
 *
 * Amounts are INR paise (smallest unit, 1 INR = 100 paise). The batch
 * job calculates the buyer-currency → INR conversion using the same
 * fx provider /checkout uses, then passes the paise figure here.
 */

export type PayoutStatus = "processing" | "paid" | "failed" | "reversed";

export type CreatePayoutInput = {
  /** RazorpayX fund_account_id (or mock equivalent). */
  fundAccountId: string;
  /** Total INR amount the seller receives, in paise. */
  amountInrPaise: number;
  /** Idempotency anchor — haat's payouts.id, so retries don't double-pay. */
  idempotencyKey: string;
  /** Short note that appears in the seller's bank statement. ≤ 30 chars. */
  narration: string;
};

export type CreatePayoutResult =
  | {
      ok: true;
      providerPayoutId: string;
      status: "processing";
    }
  | {
      ok: false;
      reason:
        | "invalid_fund_account"
        | "insufficient_balance"
        | "duplicate_idempotency"
        | "provider_error";
      message: string;
    };

export type PayoutWebhookEvent =
  | {
      type: "payout.processed";
      providerPayoutId: string;
      utr: string;
    }
  | {
      type: "payout.reversed";
      providerPayoutId: string;
      utr: string;
      message: string;
    }
  | {
      type: "payout.failed";
      providerPayoutId: string;
      reason: string;
      message: string;
    };

export type PayoutWebhookVerification =
  | { ok: true; event: PayoutWebhookEvent }
  | { ok: false; reason: "bad_signature" | "stale" | "malformed" };

/**
 * Register a seller's verified bank account with the provider so payouts
 * can be sent to it. RazorpayX models this as a Contact (the person) plus a
 * Fund Account (the bank account) — both created once, ids stored on the
 * seller row and reused for every later payout.
 */
export type RegisterBankAccountInput = {
  /** haat seller id — stored as the contact's reference for reconciliation. */
  sellerId: string;
  /** Existing contact id, when one was created earlier. */
  existingContactId?: string | null;
  contactName: string;
  email?: string | null;
  phone?: string | null;
  accountHolderName: string;
  ifsc: string;
  accountNumber: string;
};

export type RegisterBankAccountResult =
  | { ok: true; contactId: string; fundAccountId: string }
  | { ok: false; reason: "invalid_bank_details" | "provider_error"; message: string };

export interface PayoutProvider {
  readonly name: "mock" | "razorpayx";
  createPayout(input: CreatePayoutInput): Promise<CreatePayoutResult>;
  /** Create (or reuse) the provider-side contact + fund account. */
  registerBankAccount(input: RegisterBankAccountInput): Promise<RegisterBankAccountResult>;
  /** Pre-flight: provider rejects payouts to inactive / unverified fund
   *  accounts. Returns `ok: true` for the mock; the real provider hits
   *  GET /fund_accounts/{id}. */
  verifyFundAccount(fundAccountId: string): Promise<{ ok: boolean; message: string }>;
  webhookHandler(input: {
    rawBody: string;
    signatureHeader: string | null;
  }): Promise<PayoutWebhookVerification>;
}
