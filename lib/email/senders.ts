import "server-only";

/**
 * Typed senders — the clean API feature code calls. Each maps a domain event
 * to a template + subject + recipient. Keeps templates and the send plumbing
 * out of action code.
 *
 * All current senders are transactional (welcome/auth/order). Marketing
 * senders (digests) will gate on the recipient's marketing_opt_in.
 */

import { OrderConfirmation, type OrderConfirmationLine } from "@/emails/OrderConfirmation";
import { OrderDelivered } from "@/emails/OrderDelivered";
import { OrderShipped } from "@/emails/OrderShipped";
import { SellerPackReminder } from "@/emails/SellerPackReminder";
import { SellerSignupComplete } from "@/emails/SellerSignupComplete";
import { SellerTierChange } from "@/emails/SellerTierChange";
import { WelcomeBuyer } from "@/emails/WelcomeBuyer";
import { WelcomeSeller } from "@/emails/WelcomeSeller";
import { env } from "@/lib/env";
import { sendEmail } from "./send";

const APP = env.NEXT_PUBLIC_APP_URL;

export function sendWelcomeBuyerEmail(to: string, name?: string) {
  return sendEmail({
    to,
    subject: "Welcome to haat",
    react: WelcomeBuyer({ name, shopUrl: APP }),
    kind: "transactional",
    template: "welcome-buyer",
    idempotencyKey: `welcome-buyer:${to}`,
  });
}

export function sendWelcomeSellerEmail(to: string, name?: string) {
  return sendEmail({
    to,
    subject: "Welcome to haat — let's set up your shop",
    react: WelcomeSeller({ name, continueUrl: `${APP}/seller/signup/business` }),
    kind: "transactional",
    template: "welcome-seller",
    idempotencyKey: `welcome-seller:${to}`,
  });
}

export function sendSellerSignupCompleteEmail({
  to,
  sellerId,
  name,
  tierLabel,
  nextHint,
}: {
  to: string;
  sellerId: string;
  name?: string;
  tierLabel: string;
  nextHint?: string | null;
}) {
  return sendEmail({
    to,
    subject: `Your shop is live on haat — current tier: ${tierLabel}`,
    react: SellerSignupComplete({
      name,
      tierLabel,
      nextHint,
      dashboardUrl: `${APP}/seller`,
      firstListingUrl: `${APP}/seller/listings/new`,
    }),
    kind: "transactional",
    template: "seller-signup-complete",
    // Key on sellerId not email so the email is sent at most once per seller
    // even if they change email later. Refreshes on /signup/complete won't
    // re-send because the page also guards via onboardingCompletedAt.
    idempotencyKey: `seller-signup-complete:${sellerId}`,
  });
}

// ---------------------------------------------------------------------------
// Order lifecycle senders (P3.C071-075)
//
// One email per state change the BUYER cares about:
//   • OrderConfirmation — fires from createOrder (today, fire-and-forget).
//   • OrderShipped      — fires from the seller mark-packed flow when it
//                         lands at P4.C043 (one per per-seller bundle).
//   • OrderDelivered    — fires from the carrier-webhook → shipment
//                         deliveredAt path in P4.C046 (one per shipment).
//
// Idempotency: keyed on (order_number, kind, optional bundle index) so
// retries don't double-send.
// ---------------------------------------------------------------------------

export type SendOrderConfirmationInput = {
  to: string;
  buyerFirstName?: string | null;
  orderNumber: string;
  lines: OrderConfirmationLine[];
  subtotalFormatted: string;
  shippingFormatted: string;
  dutyFormatted?: string | null;
  taxFormatted?: string | null;
  totalFormatted: string;
  shipToCity: string;
  shipToCountry: string;
  sellerCount: number;
};

export function sendOrderConfirmationEmail(input: SendOrderConfirmationInput) {
  return sendEmail({
    to: input.to,
    subject: `Order ${input.orderNumber} — confirmed`,
    react: OrderConfirmation({
      buyerFirstName: input.buyerFirstName,
      orderNumber: input.orderNumber,
      lines: input.lines,
      subtotalFormatted: input.subtotalFormatted,
      shippingFormatted: input.shippingFormatted,
      dutyFormatted: input.dutyFormatted,
      taxFormatted: input.taxFormatted,
      totalFormatted: input.totalFormatted,
      trackingUrl: `${APP}/orders/${input.orderNumber}`,
      shipToCity: input.shipToCity,
      shipToCountry: input.shipToCountry,
      sellerCount: input.sellerCount,
    }),
    kind: "transactional",
    template: "order-confirmation",
    idempotencyKey: `order-confirmation:${input.orderNumber}`,
  });
}

export type SendOrderShippedInput = {
  to: string;
  buyerFirstName?: string | null;
  orderNumber: string;
  shipmentId: string;
  sellerName: string;
  carrier: string;
  trackingNumber: string | null;
  etaWindowText: string | null;
};

export function sendOrderShippedEmail(input: SendOrderShippedInput) {
  return sendEmail({
    to: input.to,
    subject: `Your ${input.sellerName} piece is on its way (${input.orderNumber})`,
    react: OrderShipped({
      buyerFirstName: input.buyerFirstName,
      orderNumber: input.orderNumber,
      sellerName: input.sellerName,
      carrier: input.carrier,
      trackingNumber: input.trackingNumber,
      etaWindowText: input.etaWindowText,
      trackingUrl: `${APP}/orders/${input.orderNumber}`,
    }),
    kind: "transactional",
    template: "order-shipped",
    // Keyed on shipmentId so multi-bundle orders fire one email per
    // bundle, never twice for the same one.
    idempotencyKey: `order-shipped:${input.shipmentId}`,
  });
}

export type SendOrderDeliveredInput = {
  to: string;
  buyerFirstName?: string | null;
  orderNumber: string;
  shipmentId: string;
  sellerFirstName: string;
  bundleUsdEquivalent: number | null;
};

// ---------------------------------------------------------------------------
// Seller pack-reminder (P4.C044)
// ---------------------------------------------------------------------------

export type SendSellerPackReminderInput = {
  to: string;
  sellerFirstName?: string | null;
  orderNumber: string;
  shipmentId: string;
  hoursOpen: number;
};

export function sendSellerPackReminderEmail(input: SendSellerPackReminderInput) {
  return sendEmail({
    to: input.to,
    subject: `A buyer's waiting — order ${input.orderNumber} hasn't shipped yet`,
    react: SellerPackReminder({
      sellerFirstName: input.sellerFirstName,
      orderNumber: input.orderNumber,
      hoursOpen: input.hoursOpen,
      orderUrl: `${APP}/seller/orders/${input.orderNumber}`,
    }),
    kind: "transactional",
    template: "seller-pack-reminder",
    // Keyed on shipmentId so a re-run of the cron in the same window
    // doesn't send the seller a second nudge for the same bundle.
    idempotencyKey: `seller-pack-reminder:${input.shipmentId}`,
  });
}

export function sendOrderDeliveredEmail(input: SendOrderDeliveredInput) {
  return sendEmail({
    to: input.to,
    subject: `Delivered — ${input.orderNumber}`,
    react: OrderDelivered({
      buyerFirstName: input.buyerFirstName,
      orderNumber: input.orderNumber,
      sellerFirstName: input.sellerFirstName,
      reviewUrl: `${APP}/orders/${input.orderNumber}/review`,
      trackingUrl: `${APP}/orders/${input.orderNumber}`,
      bundleUsdEquivalent: input.bundleUsdEquivalent,
    }),
    kind: "transactional",
    template: "order-delivered",
    idempotencyKey: `order-delivered:${input.shipmentId}`,
  });
}

// ---------------------------------------------------------------------------
// Seller tier change — promotion / warning / demotion (P5.C012-013)
// ---------------------------------------------------------------------------

export type SendSellerTierEmailInput = {
  to: string;
  sellerFirstName?: string | null;
  kind: "promoted" | "warned" | "demoted";
  targetTier: "new" | "verified" | "trade";
  reason?: string | null;
};

const TIER_KIND_SUBJECT: Record<
  SendSellerTierEmailInput["kind"],
  (tier: SendSellerTierEmailInput["targetTier"]) => string
> = {
  promoted: (tier) =>
    tier === "trade" ? "You've earned Trade on haat" : "You've earned haat verified",
  warned: () => "A heads-up on your haat tier",
  demoted: (tier) =>
    `Your haat tier moved to ${tier === "verified" ? "haat verified" : tier === "new" ? "New" : "Trade"}`,
};

export function sendSellerTierEmail(input: SendSellerTierEmailInput) {
  return sendEmail({
    to: input.to,
    subject: TIER_KIND_SUBJECT[input.kind](input.targetTier),
    react: SellerTierChange({
      sellerFirstName: input.sellerFirstName,
      kind: input.kind,
      targetTier: input.targetTier,
      dashboardUrl: `${APP}/seller`,
      reason: input.reason ?? null,
    }),
    kind: "transactional",
    template: `seller-tier-${input.kind}`,
    // Keyed on (kind, target) so a re-warn during the 7d window
    // doesn't re-send; the underlying applyTierEvaluation guard
    // also stops the second issue, but this is belt-and-braces.
    idempotencyKey: `seller-tier-${input.kind}-${input.targetTier}:${input.to}`,
  });
}
