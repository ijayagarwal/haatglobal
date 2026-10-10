import "server-only";

/**
 * Typed senders — the clean API feature code calls. Each maps a domain event
 * to a template + subject + recipient. Keeps templates and the send plumbing
 * out of action code.
 *
 * All current senders are transactional (welcome/auth/order). Marketing
 * senders (digests) will gate on the recipient's marketing_opt_in.
 */

import { BackInStockAlert } from "@/emails/BackInStockAlert";
import { BuyerFirstQuote } from "@/emails/BuyerFirstQuote";
import { BuyerQuoteResponse } from "@/emails/BuyerQuoteResponse";
import { LifecycleNudge } from "@/emails/LifecycleNudge";
import { NewsletterDigest, type NewsletterDigestProps } from "@/emails/NewsletterDigest";
import { NotificationDigest, type NotificationDigestItem } from "@/emails/NotificationDigest";
import { OrderConfirmation, type OrderConfirmationLine } from "@/emails/OrderConfirmation";
import { OrderDelivered } from "@/emails/OrderDelivered";
import { OrderShipped } from "@/emails/OrderShipped";
import { PriceDropAlert } from "@/emails/PriceDropAlert";
import { SampleConversionNudge } from "@/emails/SampleConversionNudge";
import { SellerNewOrder } from "@/emails/SellerNewOrder";
import { SellerPackReminder } from "@/emails/SellerPackReminder";
import { SellerQuoteRequest } from "@/emails/SellerQuoteRequest";
import { SellerResume } from "@/emails/SellerResume";
import { SellerRfqInvite } from "@/emails/SellerRfqInvite";
import { SellerSignupComplete } from "@/emails/SellerSignupComplete";
import { SellerTierChange } from "@/emails/SellerTierChange";
import { SupportReply } from "@/emails/SupportReply";
import { WarRoomDigest } from "@/emails/WarRoomDigest";
import { WelcomeBuyer } from "@/emails/WelcomeBuyer";
import { WelcomeSeller } from "@/emails/WelcomeSeller";
import { env } from "@/lib/env";
import { orderTrackingPath } from "@/lib/orders/access-key";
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

/**
 * Field-rep "resume your onboarding" link — Plan P6.C012. Sent
 * when a rep clicks "Email resume link to seller" so the seller
 * can pick up the next step on their own device (Aadhaar OTP,
 * bank penny-drop). Idempotency-keyed on (sellerId, nextStepPath)
 * so repeated rep clicks at the same step don't spam.
 */
export function sendSellerResumeEmail({
  to,
  name,
  nextStepPath,
}: {
  to: string;
  name: string | null;
  nextStepPath: string;
}) {
  const continueUrl = `${APP}${nextStepPath}`;
  return sendEmail({
    to,
    subject: "Pick up where you left off on haat",
    react: SellerResume({
      name,
      continueUrl,
      nextStepLabel: labelForResumeStep(nextStepPath),
    }),
    kind: "transactional",
    template: "seller-resume",
    idempotencyKey: `seller-resume:${to}:${nextStepPath}`,
  });
}

function labelForResumeStep(path: string): string {
  if (path.endsWith("/business")) return "business basics";
  if (path.endsWith("/identity")) return "identity verification";
  if (path.endsWith("/gst")) return "GST or IEC details";
  if (path.endsWith("/bank")) return "your bank account";
  if (path.endsWith("/complete")) return "finishing your signup";
  return "the next step";
}

/**
 * Lifecycle nudge — Plan P6.C078 + C079. One template, four
 * (audience × stage) variants. Idempotency-keyed on
 * (audience, stage, userId) so the daily cron is safe to
 * over-fire.
 */
export function sendLifecycleNudgeEmail({
  to,
  audience,
  stage,
  name,
  userId,
}: {
  to: string;
  audience: "buyer" | "seller";
  stage: "day3" | "day7";
  name: string | null;
  userId: string;
}) {
  const ctaPath = audience === "seller" ? "/seller" : "/collections/gi-treasures";
  return sendEmail({
    to,
    subject:
      audience === "seller" && stage === "day3"
        ? "A quick lift for your listings"
        : audience === "seller" && stage === "day7"
          ? "Let's get your story published"
          : audience === "buyer" && stage === "day3"
            ? "Three days in — a few pieces to see"
            : "A week with haat",
    react: LifecycleNudge({
      audience,
      stage,
      name,
      ctaUrl: `${APP}${ctaPath}`,
    }),
    kind: "marketing",
    template: `lifecycle-${audience}-${stage}`,
    idempotencyKey: `lifecycle-${audience}-${stage}:${userId}`,
  });
}

/**
 * War-room daily digest — Plan P6.C072. Sent at 8am IST by the
 * cron at /api/v1/cron/war-room-email. Idempotency-keyed on
 * (recipient, day) so a cron re-fire never spams.
 */
export function sendWarRoomDigestEmail({
  to,
  date,
  metrics,
  queues,
  disabledFlags,
}: {
  to: string;
  date: string;
  metrics: Array<{ label: string; value: number; caption?: string }>;
  queues: Array<{ label: string; value: number }>;
  disabledFlags: Array<{ key: string; description: string }>;
}) {
  return sendEmail({
    to,
    subject: `haat war-room digest · ${date}`,
    react: WarRoomDigest({
      date,
      metrics,
      queues,
      disabledFlags,
      dashboardUrl: `${APP}/admin`,
    }),
    kind: "transactional",
    template: "war-room-digest",
    idempotencyKey: `war-room-digest:${to}:${date}`,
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
      trackingUrl: `${APP}${orderTrackingPath(input.orderNumber)}`,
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
      trackingUrl: `${APP}${orderTrackingPath(input.orderNumber)}`,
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

export type SendSellerNewOrderInput = {
  to: string;
  sellerFirstName?: string | null;
  sellerId: string;
  orderNumber: string;
  itemCount: number;
};

export function sendSellerNewOrderEmail(input: SendSellerNewOrderInput) {
  return sendEmail({
    to: input.to,
    subject: `New order ${input.orderNumber} — time to pack`,
    react: SellerNewOrder({
      sellerFirstName: input.sellerFirstName,
      orderNumber: input.orderNumber,
      itemCount: input.itemCount,
      orderUrl: `${APP}/seller/orders/${input.orderNumber}`,
    }),
    kind: "transactional",
    template: "seller-new-order",
    // One email per (order, seller) — a createOrder retry on the same
    // payment intent can't double-send.
    idempotencyKey: `seller-new-order:${input.orderNumber}:${input.sellerId}`,
  });
}

// ---------------------------------------------------------------------------
// Per-product RFQ (bulk quote requests)
// ---------------------------------------------------------------------------

export type SendSellerQuoteRequestInput = {
  to: string;
  sellerFirstName?: string | null;
  productTitle: string;
  quantity: number;
  requestId: string;
};

export function sendSellerQuoteRequestEmail(input: SendSellerQuoteRequestInput) {
  return sendEmail({
    to: input.to,
    subject: `Bulk quote request — ${input.quantity.toLocaleString("en-US")} × ${input.productTitle}`,
    react: SellerQuoteRequest({
      sellerFirstName: input.sellerFirstName,
      productTitle: input.productTitle,
      quantity: input.quantity,
      rfqUrl: `${APP}/seller/rfqs`,
    }),
    kind: "transactional",
    template: "seller-quote-request",
    idempotencyKey: `seller-quote-request:${input.requestId}`,
  });
}

export type SendBuyerQuoteResponseInput = {
  to: string;
  buyerFirstName?: string | null;
  productTitle: string;
  declined: boolean;
  responseNote?: string | null;
  requestId: string;
};

export function sendBuyerQuoteResponseEmail(input: SendBuyerQuoteResponseInput) {
  return sendEmail({
    to: input.to,
    subject: input.declined
      ? `Update on your quote request for ${input.productTitle}`
      : `Your bulk quote for ${input.productTitle} is in`,
    react: BuyerQuoteResponse({
      buyerFirstName: input.buyerFirstName,
      productTitle: input.productTitle,
      declined: input.declined,
      responseNote: input.responseNote ?? null,
      viewUrl: `${APP}/account/quote-requests`,
    }),
    kind: "transactional",
    template: "buyer-quote-response",
    idempotencyKey: `buyer-quote-response:${input.requestId}`,
  });
}

export type SendSupportReplyInput = {
  to: string;
  /** Support message id — one email per reply, never a duplicate. */
  messageId: string;
  name?: string | null;
  subject: string;
  replyBody: string;
  /** True when the ticket belongs to a signed-in user (thread link works). */
  hasAccount: boolean;
};

/**
 * The admin's answer to a support ticket. THE delivery path — without this
 * a reply only ever existed inside the admin panel. The body travels in the
 * email so guest tickets (no account) can read it; account holders also get
 * a link through to the thread to follow up.
 */
export function sendSupportReplyEmail(input: SendSupportReplyInput) {
  return sendEmail({
    to: input.to,
    subject: `Re: ${input.subject}`,
    react: SupportReply({
      name: input.name ?? null,
      subject: input.subject,
      replyBody: input.replyBody,
      viewUrl: input.hasAccount ? `${APP}/account/support` : null,
      replyToEmail: env.EMAIL_REPLY_TO,
    }),
    kind: "transactional",
    template: "support-reply",
    // Guests answer by hitting reply, so the thread has to come back to a
    // mailbox a human reads — not the no-reply sender.
    replyTo: env.EMAIL_REPLY_TO,
    idempotencyKey: `support-reply:${input.messageId}`,
  });
}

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
      trackingUrl: `${APP}${orderTrackingPath(input.orderNumber)}`,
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

// ---------------------------------------------------------------------------
// Seller RFQ invite — Plan P5.C028
//
// Sent to each of the 10 trade-tier sellers picked by the matcher.
// Buyer identity stays masked (only country + specs surface) until
// the seller's quote is accepted.
//
// Idempotency keyed on (rfqId, sellerId) so the matcher running
// twice for the same RFQ (rare — manual retry from admin) doesn't
// double-send.
// ---------------------------------------------------------------------------

export type SendSellerRfqInviteInput = {
  to: string;
  rfqId: string;
  sellerId: string;
  sellerFirstName?: string | null;
  categoryLabel: string;
  quantity: number;
  destinationCountry: string;
  buyerCountry: string;
  specsExcerpt: string;
  closesAtLabel: string;
};

export function sendSellerRfqInviteEmail(input: SendSellerRfqInviteInput) {
  return sendEmail({
    to: input.to,
    subject: `RFQ: ${input.categoryLabel} · ${input.quantity.toLocaleString("en-US")} units`,
    react: SellerRfqInvite({
      sellerFirstName: input.sellerFirstName,
      categoryLabel: input.categoryLabel,
      quantity: input.quantity,
      destinationCountry: input.destinationCountry,
      buyerCountry: input.buyerCountry,
      specsExcerpt: input.specsExcerpt,
      closesAtLabel: input.closesAtLabel,
      rfqUrl: `${APP}/seller/rfqs/${input.rfqId}`,
    }),
    kind: "transactional",
    template: "seller-rfq-invite",
    idempotencyKey: `seller-rfq-invite:${input.rfqId}:${input.sellerId}`,
  });
}

// ---------------------------------------------------------------------------
// Buyer first-quote — Plan P5.C029
//
// Fires once per RFQ on the first quote arrival. Subsequent quotes
// land silently on the dashboard.
// ---------------------------------------------------------------------------

export type SendBuyerFirstQuoteInput = {
  to: string;
  buyerFirstName?: string | null;
  rfqId: string;
  categoryLabel: string;
};

export function sendBuyerFirstQuoteEmail(input: SendBuyerFirstQuoteInput) {
  return sendEmail({
    to: input.to,
    subject: `Quote received — your ${input.categoryLabel} RFQ`,
    react: BuyerFirstQuote({
      buyerFirstName: input.buyerFirstName,
      categoryLabel: input.categoryLabel,
      rfqUrl: `${APP}/b2b/rfq/${input.rfqId}/quotes`,
    }),
    kind: "transactional",
    template: "buyer-first-quote",
    // Keyed on rfqId so only the first arrival fires the email;
    // subsequent quote submissions on the same RFQ are silent.
    idempotencyKey: `buyer-first-quote:${input.rfqId}`,
  });
}

// ---------------------------------------------------------------------------
// Sample-conversion nudges — Plan P5.C049
// ---------------------------------------------------------------------------

export type SendSampleConversionNudgeInput = {
  to: string;
  buyerFirstName?: string | null;
  orderNumber: string;
  sellerBusinessName: string;
  productTitle: string;
  milestone: "7d" | "14d";
  /** Pre-fill the new-RFQ form with this seller's id + the
   *  sample's category (the page reads query params). */
  rfqQuery: string;
};

export function sendSampleConversionNudgeEmail(input: SendSampleConversionNudgeInput) {
  return sendEmail({
    to: input.to,
    subject:
      input.milestone === "14d"
        ? `Two weeks on — scaling ${input.productTitle}?`
        : `A week on — what did you think of ${input.productTitle}?`,
    react: SampleConversionNudge({
      buyerFirstName: input.buyerFirstName,
      sellerBusinessName: input.sellerBusinessName,
      productTitle: input.productTitle,
      milestone: input.milestone,
      rfqUrl: `${APP}/b2b/rfq/new?${input.rfqQuery}`,
    }),
    kind: "transactional",
    template: "sample-conversion-nudge",
    // Keyed on (orderNumber, milestone) so each milestone fires
    // exactly once even if the hourly cron lapses + retries.
    idempotencyKey: `sample-nudge-${input.milestone}:${input.orderNumber}`,
  });
}

// ---------------------------------------------------------------------------
// Newsletter digest — Plan P5.C066
// ---------------------------------------------------------------------------

export type SendNewsletterDigestInput = {
  to: string;
  /** Cron-stamped issue id (e.g. "2026-W23") so the idempotency
   *  key dedupes across retries. */
  issueId: string;
  unsubscribeToken: string;
  payload: Omit<NewsletterDigestProps, "unsubscribeUrl">;
};

export function sendNewsletterDigestEmail(input: SendNewsletterDigestInput) {
  const unsubscribeUrl = `${APP}/newsletter/unsubscribe?token=${encodeURIComponent(input.unsubscribeToken)}`;
  return sendEmail({
    to: input.to,
    subject: "The haat journal — this week",
    react: NewsletterDigest({ ...input.payload, unsubscribeUrl }),
    kind: "marketing",
    template: "newsletter-digest",
    idempotencyKey: `newsletter-digest-${input.issueId}:${input.to}`,
  });
}

// ---------------------------------------------------------------------------
// Wishlist price-drop alert — Plan P5.C067
// ---------------------------------------------------------------------------

export type SendPriceDropAlertInput = {
  to: string;
  buyerFirstName?: string | null;
  productId: string;
  productSlug: string;
  productTitle: string;
  sellerName: string;
  oldPriceFormatted: string;
  newPriceFormatted: string;
  /** Snapshot of the new price in INR paise — used in the
   *  idempotency key so two distinct price drops don't dedupe. */
  newPriceInr: number;
};

export function sendPriceDropAlertEmail(input: SendPriceDropAlertInput) {
  return sendEmail({
    to: input.to,
    subject: `Cheaper today — ${input.productTitle} dropped to ${input.newPriceFormatted}`,
    react: PriceDropAlert({
      buyerFirstName: input.buyerFirstName,
      productTitle: input.productTitle,
      sellerName: input.sellerName,
      oldPriceFormatted: input.oldPriceFormatted,
      newPriceFormatted: input.newPriceFormatted,
      productUrl: `${APP}/products/${input.productSlug}`,
      emailPreferencesUrl: `${APP}/account/email-preferences`,
    }),
    kind: "transactional",
    template: "price-drop-alert",
    // Keyed on (product, recipient, newPrice) so the same drop
    // doesn't fire twice on cron retry, but a *subsequent* drop
    // to a different price does fire.
    idempotencyKey: `price-drop:${input.productId}:${input.newPriceInr}:${input.to}`,
  });
}

// ---------------------------------------------------------------------------
// Back-in-stock alert — Plan P5.C068
// ---------------------------------------------------------------------------

export type SendBackInStockAlertInput = {
  to: string;
  buyerFirstName?: string | null;
  variantId: string;
  productSlug: string;
  productTitle: string;
  variantLabel: string;
  sellerName: string;
};

export function sendBackInStockAlertEmail(input: SendBackInStockAlertInput) {
  return sendEmail({
    to: input.to,
    subject: `${input.productTitle} (${input.variantLabel}) is back`,
    react: BackInStockAlert({
      buyerFirstName: input.buyerFirstName,
      productTitle: input.productTitle,
      variantLabel: input.variantLabel,
      sellerName: input.sellerName,
      productUrl: `${APP}/products/${input.productSlug}`,
      emailPreferencesUrl: `${APP}/account/email-preferences`,
    }),
    kind: "transactional",
    template: "back-in-stock-alert",
    // Keyed on (variant, recipient) — the cron flips notifiedAt
    // anyway, but the email-layer key is a second guard.
    idempotencyKey: `back-in-stock:${input.variantId}:${input.to}`,
  });
}

// ---------------------------------------------------------------------------
// Notification digest — Plan P5.C089
// ---------------------------------------------------------------------------

export type SendNotificationDigestInput = {
  to: string;
  recipientFirstName?: string | null;
  items: NotificationDigestItem[];
  feedUrl: string;
  /** Cron-stamped run id so retries dedupe per recipient + run. */
  runId: string;
};

export function sendNotificationDigestEmail(input: SendNotificationDigestInput) {
  return sendEmail({
    to: input.to,
    subject:
      input.items.length === 1
        ? "One thing waiting on haat"
        : `${input.items.length} things waiting on haat`,
    react: NotificationDigest({
      recipientFirstName: input.recipientFirstName,
      items: input.items,
      feedUrl: input.feedUrl,
    }),
    kind: "transactional",
    template: "notification-digest",
    idempotencyKey: `notif-digest-${input.runId}:${input.to}`,
  });
}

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
