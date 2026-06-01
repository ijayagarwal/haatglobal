/**
 * MockPaymentProvider — Build Spec §15 stand-in for Razorpay International
 * / Stripe. Lifecycle is Stripe-shaped (PaymentIntent + clientSecret) so the
 * UI doesn't change when the real PSP swaps in at P4.C001-005.
 *
 * Behaviour rules (deterministic where it matters, random elsewhere):
 *   • Card number 4242 4242 4242 4242 → succeeds.
 *   • Card number 4000 0000 0000 0002 → declines with `card_declined`.
 *   • Card number 4000 0000 0000 9995 → declines with `insufficient_funds`.
 *   • Card number 4000 0000 0000 0127 → declines with `incorrect_cvc`.
 *   • Card number 4000 0000 0000 0069 → declines with `expired_card`.
 *   • Anything else → Luhn check; if it passes, 95% succeed / 5% random
 *     `processing_error` decline. If it fails Luhn, `card_declined`.
 *
 * Wallets always "succeed" at the mock — the real provider gates these on
 * device support; the wallet UI is already disabled below until we wire it.
 *
 * Spec p95: payment completes in <3s. We add 400-1200ms artificial latency
 * so the UI's loading state is exercised honestly without a CI-hostile
 * sleep budget.
 */

import { randomUUID } from "node:crypto";
import type {
  AttachPaymentMethodInput,
  AttachPaymentMethodResult,
  ChargeSavedMethodInput,
  ConfirmIntentInput,
  ConfirmIntentResult,
  CreateIntentInput,
  PaymentIntent,
  PaymentProvider,
  RefundIntentInput,
  RefundIntentResult,
  WebhookVerification,
} from "./types";

const SIMULATED_LATENCY_MS = [400, 1200] as const;
const RANDOM_DECLINE_RATE = 0.05;

const TEST_CARDS: Record<string, ConfirmIntentResult["status"] | "succeeded"> = {
  "4242424242424242": "succeeded",
  "4000000000000002": "failed",
  "4000000000009995": "failed",
  "4000000000000127": "failed",
  "4000000000000069": "failed",
};
const TEST_CARD_REASONS: Record<
  string,
  Extract<ConfirmIntentResult, { status: "failed" }>["reason"]
> = {
  "4000000000000002": "card_declined",
  "4000000000009995": "insufficient_funds",
  "4000000000000127": "incorrect_cvc",
  "4000000000000069": "expired_card",
};

export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock" as const;

  async createIntent(input: CreateIntentInput): Promise<PaymentIntent> {
    await jitter();
    const intentId = `pi_mock_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
    // Stripe's client_secret format is `{intentId}_secret_{rand}`; we mimic
    // it so the client side type-checks the same regex when the real PSP
    // swaps in.
    const clientSecret = `${intentId}_secret_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
    return {
      intentId,
      clientSecret,
      amountMinor: input.amountMinor,
      currency: input.currency,
      status: "requires_payment_method",
    };
  }

  async confirmIntent(input: ConfirmIntentInput): Promise<ConfirmIntentResult> {
    await jitter();
    // Replay-protect: the clientSecret must start with the intentId, same
    // as Stripe. Misuse here is a bug in the caller, not the buyer.
    if (!input.clientSecret.startsWith(`${input.intentId}_secret_`)) {
      return failed(input.intentId, "processing_error", "Invalid client secret.");
    }

    if (input.method.kind === "wallet") {
      // Mocked wallets always succeed — the UI gates these behind a feature
      // flag until Apple Pay / Google Pay / PayPal land for real (P4).
      return { status: "succeeded", intentId: input.intentId, chargedMinor: 0 };
    }

    const digits = input.method.cardNumber.replace(/[^0-9]/g, "");

    // Forced test-card behaviour first — these short-circuit the Luhn +
    // randomness so tests + manual QA are deterministic.
    if (TEST_CARDS[digits]) {
      const status = TEST_CARDS[digits];
      if (status === "succeeded") {
        return { status: "succeeded", intentId: input.intentId, chargedMinor: 0 };
      }
      return failed(input.intentId, TEST_CARD_REASONS[digits] ?? "card_declined");
    }

    if (!isLuhn(digits)) {
      return failed(input.intentId, "card_declined");
    }
    if (Math.random() < RANDOM_DECLINE_RATE) {
      return failed(input.intentId, "processing_error");
    }
    return { status: "succeeded", intentId: input.intentId, chargedMinor: 0 };
  }

  async attachPaymentMethod(input: AttachPaymentMethodInput): Promise<AttachPaymentMethodResult> {
    await jitter();
    if (input.method.kind !== "card") {
      return {
        ok: false,
        reason: "not_supported",
        message: "Mock provider vault only stores card methods for MVP.",
      };
    }
    const digits = input.method.cardNumber.replace(/[^0-9]/g, "");
    // Re-use the same decline matrix as confirmIntent so test cards
    // behave consistently between "checkout one-off" and "save card".
    if (TEST_CARDS[digits] === "failed") {
      return {
        ok: false,
        reason: "card_declined",
        message: messageFor(TEST_CARD_REASONS[digits] ?? "card_declined"),
      };
    }
    if (!isLuhn(digits)) {
      return { ok: false, reason: "invalid_card", message: "Card number isn't valid." };
    }
    return {
      ok: true,
      method: {
        providerPaymentMethodId: `pm_mock_${randomUUID().replace(/-/g, "").slice(0, 24)}`,
        providerCustomerId: `cus_mock_${input.userId.replace(/-/g, "").slice(0, 24)}`,
        brand: detectBrand(digits),
        last4: digits.slice(-4),
        expMonth: input.method.expMonth,
        expYear: input.method.expYear,
      },
    };
  }

  async chargeSavedMethod(input: ChargeSavedMethodInput): Promise<ConfirmIntentResult> {
    await jitter();
    if (!input.providerPaymentMethodId.startsWith("pm_mock_")) {
      return {
        status: "failed",
        intentId: `pi_mock_${randomUUID().replace(/-/g, "").slice(0, 24)}`,
        reason: "card_declined",
        message: "Saved method isn't from the mock vault.",
      };
    }
    // Charge succeeds — same 95% rate as one-off cards, no random
    // decline path because the vault token has already been validated.
    return {
      status: "succeeded",
      intentId: `pi_mock_${randomUUID().replace(/-/g, "").slice(0, 24)}`,
      chargedMinor: input.amountMinor,
    };
  }

  async refundIntent(input: RefundIntentInput): Promise<RefundIntentResult> {
    await jitter();
    if (!input.intentId.startsWith("pi_mock_")) {
      return {
        ok: false,
        reason: "not_found",
        message: "Mock provider only refunds its own intent ids.",
      };
    }
    return {
      ok: true,
      refundId: `re_mock_${randomUUID().replace(/-/g, "").slice(0, 24)}`,
      // amountMinor=undefined means full refund; the mock has no notion
      // of original charge value, so we echo whatever the caller asked
      // for (or 0 for "full" since we can't know without state).
      refundedMinor: input.amountMinor ?? 0,
    };
  }

  async webhookHandler(input: {
    rawBody: string;
    signatureHeader: string | null;
  }): Promise<WebhookVerification> {
    // The mock accepts any signature. Real providers verify with HMAC
    // (Razorpay) or Stripe-Signature (Stripe) — wires in P4.C004+.
    if (!input.rawBody || input.rawBody.length === 0) {
      return { ok: false, reason: "malformed" };
    }
    try {
      const parsed = JSON.parse(input.rawBody);
      if (
        parsed?.type === "payment_intent.succeeded" ||
        parsed?.type === "payment_intent.payment_failed" ||
        parsed?.type === "payment_intent.canceled"
      ) {
        return {
          ok: true,
          event: {
            type: parsed.type,
            intentId: String(parsed.intentId),
            amountMinor: Number(parsed.amountMinor),
            currency: parsed.currency,
            metadata: parsed.metadata,
          },
        };
      }
      return { ok: false, reason: "malformed" };
    } catch {
      return { ok: false, reason: "malformed" };
    }
  }
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests).
// ---------------------------------------------------------------------------

/** Standard Luhn checksum — same algorithm every PSP applies first. */
export function isLuhn(numericString: string): boolean {
  const digits = numericString.replace(/[^0-9]/g, "");
  if (digits.length < 12 || digits.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function failed(
  intentId: string,
  reason: Extract<ConfirmIntentResult, { status: "failed" }>["reason"],
  message?: string,
): ConfirmIntentResult {
  return {
    status: "failed",
    intentId,
    reason,
    message: message ?? messageFor(reason),
  };
}

function messageFor(reason: Extract<ConfirmIntentResult, { status: "failed" }>["reason"]): string {
  switch (reason) {
    case "card_declined":
      return "Your bank declined the payment. Try another card or method.";
    case "insufficient_funds":
      return "Your card was declined for insufficient funds.";
    case "incorrect_cvc":
      return "The security code (CVC) didn't match. Check the back of your card.";
    case "expired_card":
      return "That card is expired. Try a different one.";
    case "processing_error":
      return "Couldn't process the payment right now. Try again in a moment.";
    case "wallet_unavailable":
      return "That wallet isn't available right now.";
  }
}

/** Crude brand detection from BIN prefix — same heuristic Stripe.js
 *  ships in its card-element preview before tokenisation. */
function detectBrand(digits: string): string {
  if (/^4/.test(digits)) return "visa";
  if (/^5[1-5]/.test(digits)) return "mastercard";
  if (/^3[47]/.test(digits)) return "amex";
  if (/^6(?:011|5)/.test(digits)) return "discover";
  return "unknown";
}

async function jitter(): Promise<void> {
  const [lo, hi] = SIMULATED_LATENCY_MS;
  const ms = Math.floor(lo + Math.random() * (hi - lo));
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const MOCK_TEST_CARDS = TEST_CARDS;
