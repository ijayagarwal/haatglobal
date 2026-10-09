/**
 * Payment provider seam (Build Spec §8.2 / §15).
 *
 * Stripe-style PaymentIntent lifecycle:
 *
 *     createIntent  → { intentId, clientSecret, status: requires_payment_method }
 *     confirmIntent → { status: succeeded | failed | requires_action,
 *                       failureReason? }
 *     webhookHandler( request ) → verifies signature, parses event, returns
 *                                 the canonical PaymentEvent the order/escrow
 *                                 jobs consume.
 *
 * Why Stripe-shaped? It maps cleanly to Razorpay International's order/
 * payment pair and to most other PSPs (Wise, Adyen). The mock returns the
 * same shape so the UI doesn't change when the real swap lands.
 *
 * Amounts are MINOR units of the buyer's currency (cents/pence/etc.) — the
 * landed-cost engine already normalises everything that way.
 */

import type { Currency } from "@/lib/fx/types";

export type PaymentIntentStatus =
  | "requires_payment_method"
  | "requires_confirmation"
  | "requires_action"
  | "processing"
  | "succeeded"
  | "failed"
  | "canceled";

export type PaymentMethodInput =
  | {
      kind: "card";
      cardNumber: string; // raw digits — provider tokenises
      expMonth: number;
      expYear: number; // 4-digit
      cvc: string;
      holderName: string;
      postalCode: string;
    }
  | { kind: "wallet"; wallet: "apple_pay" | "google_pay" | "paypal" };

export type CreateIntentInput = {
  amountMinor: number;
  currency: Currency;
  /** What the buyer will see on the statement; max 22 chars per Stripe convention. */
  statementDescriptor?: string;
  /** Server-side bookkeeping; passed through to the webhook event. */
  metadata?: Record<string, string>;
};

export type PaymentIntent = {
  intentId: string;
  clientSecret: string;
  amountMinor: number;
  currency: Currency;
  status: PaymentIntentStatus;
};

export type ConfirmIntentInput = {
  intentId: string;
  clientSecret: string;
  method: PaymentMethodInput;
};

export type ConfirmIntentResult =
  | { status: "succeeded"; intentId: string; chargedMinor: number }
  | {
      status: "failed";
      intentId: string;
      reason:
        | "card_declined"
        | "insufficient_funds"
        | "incorrect_cvc"
        | "expired_card"
        | "processing_error"
        | "wallet_unavailable";
      message: string;
    }
  | {
      status: "requires_action";
      intentId: string;
      nextActionUrl: string; // e.g. 3DS redirect
    };

export type WebhookVerification =
  | {
      ok: true;
      event: {
        type:
          | "payment_intent.succeeded"
          | "payment_intent.payment_failed"
          | "payment_intent.canceled";
        intentId: string;
        amountMinor: number;
        currency: Currency;
        metadata?: Record<string, string>;
      };
    }
  | { ok: false; reason: "bad_signature" | "stale" | "malformed" };

/**
 * What the PSP itself says was collected against an intent. createOrder
 * asks for this before booking an order as paid — the browser telling us
 * "it went through" is not proof, the provider's own record is.
 *
 * `paid` is true only when the money is captured (not merely authorised or
 * approved). `amountMinor` is the captured amount in `currency` minor units.
 */
export type RetrievedPayment =
  | { ok: true; paid: boolean; amountMinor: number; currency: string; status: string }
  | { ok: false; reason: "not_found" | "provider_error"; message: string };

export type RefundIntentInput = {
  intentId: string;
  /** Partial refund amount in minor units; omit for full refund. */
  amountMinor?: number;
  /** Audit-trail reason — surfaced to ops via webhook metadata. */
  reason?: "duplicate" | "fraudulent" | "requested_by_customer" | "other";
};

export type RefundIntentResult =
  | { ok: true; refundId: string; refundedMinor: number }
  | {
      ok: false;
      reason: "not_supported" | "not_found" | "already_refunded" | "provider_error";
      message: string;
    };

// ---------------------------------------------------------------------------
// Saved payment methods (P4.C066)
// ---------------------------------------------------------------------------

export type SavedPaymentMethodDescriptor = {
  /** PSP vault token (pm_…, token_…, pm_mock_…). */
  providerPaymentMethodId: string;
  /** PSP customer id — required for charge-with-saved-method calls. */
  providerCustomerId: string;
  /** Decorative fields surfaced in the saved-methods picker. */
  brand?: string | null;
  last4?: string | null;
  expMonth?: number | null;
  expYear?: number | null;
};

export type AttachPaymentMethodInput = {
  /** App-level user id; used to upsert the PSP customer. */
  userId: string;
  /** Buyer email — required by most PSPs on customer create. */
  email: string;
  /** Card details. The PSP tokenises; we never store PAN. */
  method: PaymentMethodInput;
};

export type AttachPaymentMethodResult =
  | { ok: true; method: SavedPaymentMethodDescriptor }
  | {
      ok: false;
      reason: "card_declined" | "invalid_card" | "not_supported" | "provider_error";
      message: string;
    };

export type ChargeSavedMethodInput = {
  amountMinor: number;
  currency: Currency;
  providerCustomerId: string;
  providerPaymentMethodId: string;
  /** Server-side bookkeeping; passed through to the webhook event. */
  metadata?: Record<string, string>;
};

export interface PaymentProvider {
  readonly name: "mock" | "razorpay" | "stripe" | "paypal";
  createIntent(input: CreateIntentInput): Promise<PaymentIntent>;
  confirmIntent(input: ConfirmIntentInput): Promise<ConfirmIntentResult>;
  /**
   * Refund a previously-captured payment. Optional on the interface
   * because PayPal requires a capture_id we don't store at MVP — its
   * implementation returns { ok: false, reason: "not_supported" } until
   * the dedicated PayPal refund flow lands in P4.C056-060 Smart Returns.
   * The mock + Razorpay + Stripe impls fulfil this with paymentIntentId
   * alone.
   */
  refundIntent?(input: RefundIntentInput): Promise<RefundIntentResult>;
  /**
   * Read the PSP's own record of an intent — status, captured amount and
   * currency. The authoritative check createOrder runs before it writes a
   * paid order. Every real provider implements it; the mock doesn't (the
   * mock never moves money, so there is nothing to prove).
   */
  retrievePayment?(intentId: string): Promise<RetrievedPayment>;
  /**
   * Vault a card with the PSP + return a saved-method descriptor.
   * Optional because not every provider supports vaulting at MVP
   * (PayPal's saved-method path uses a different ceremony — Express
   * checkout grants vault permission post-approval; that lands when
   * the saved-method UI surfaces PayPal as a third tab).
   */
  attachPaymentMethod?(input: AttachPaymentMethodInput): Promise<AttachPaymentMethodResult>;
  /**
   * Charge a previously-vaulted payment method. The order's
   * paymentIntentId stays the canonical handle for refunds; this
   * returns a PaymentIntent shaped the same as createIntent().
   */
  chargeSavedMethod?(input: ChargeSavedMethodInput): Promise<ConfirmIntentResult>;
  /**
   * Verify + parse a provider webhook. The route handler at
   * /api/v1/webhooks/{provider} delegates here (Phase 4 wires the real
   * signatures; the mock returns a fixed verification so dev can replay
   * events via curl).
   */
  webhookHandler(input: {
    rawBody: string;
    signatureHeader: string | null;
  }): Promise<WebhookVerification>;
}
