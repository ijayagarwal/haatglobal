/**
 * Discount evaluation — pure, so the checkout preview and the order
 * transaction reach the identical number and it's testable without a DB.
 *
 * Money is integer minor units throughout. The one rounding decision is
 * documented at `percentOff`: we round DOWN, so a discount never costs a
 * fraction more than advertised and never produces a total ending in a
 * sub-unit we can't charge.
 *
 * The discount applies to the SUBTOTAL only — never to shipping, duty or
 * tax. Duty and tax are computed by the destination's rules on the goods
 * value and are remitted to that government; discounting them would mean
 * under-collecting money we owe, not giving the buyer a deal.
 */

export type DiscountKind = "percent" | "fixed";

export type DiscountRule = {
  kind: DiscountKind;
  /** percent → whole percent (1..100); fixed → minor units of `currency`. */
  value: number;
  /** Required for `fixed`; ignored for `percent`. */
  currency?: string | null;
  minSubtotalMinor?: number | null;
  maxDiscountMinor?: number | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  maxRedemptions?: number | null;
  perUserLimit?: number;
  newBuyersOnly?: boolean;
  assignedUserId?: string | null;
  active?: boolean;
};

export type DiscountContext = {
  subtotalMinor: number;
  currency: string;
  /** Null for guest checkout. */
  userId?: string | null;
  /** Paid orders this buyer already has — gates `newBuyersOnly`. */
  buyerPaidOrderCount?: number;
  /** Redemptions of this code across everyone. */
  totalRedemptions?: number;
  /** Redemptions of this code by this buyer. */
  userRedemptions?: number;
  now?: Date;
};

export type DiscountFailureReason =
  | "inactive"
  | "not_started"
  | "expired"
  | "currency_mismatch"
  | "below_minimum"
  | "not_new_buyer"
  | "not_yours"
  | "limit_reached"
  | "already_used"
  | "no_effect";

export type DiscountOutcome =
  | { ok: true; amountMinor: number }
  | { ok: false; reason: DiscountFailureReason; message: string };

/** Whole-percent off, rounded DOWN — see the file header. */
export function percentOff(subtotalMinor: number, percent: number): number {
  return Math.floor((subtotalMinor * percent) / 100);
}

/**
 * Evaluate a code against one cart. Returns the exact minor-unit amount to
 * subtract from the subtotal, or a typed reason the buyer can act on.
 */
export function evaluateDiscount(rule: DiscountRule, ctx: DiscountContext): DiscountOutcome {
  const now = ctx.now ?? new Date();

  if (rule.active === false) {
    return { ok: false, reason: "inactive", message: "That code isn't active." };
  }
  if (rule.startsAt && now < rule.startsAt) {
    return { ok: false, reason: "not_started", message: "That code isn't live yet." };
  }
  if (rule.endsAt && now > rule.endsAt) {
    return { ok: false, reason: "expired", message: "That code has expired." };
  }

  // A personal code (referral reward) belongs to exactly one buyer.
  if (rule.assignedUserId && rule.assignedUserId !== ctx.userId) {
    return { ok: false, reason: "not_yours", message: "That code isn't valid on this account." };
  }

  if (rule.newBuyersOnly && (ctx.buyerPaidOrderCount ?? 0) > 0) {
    return {
      ok: false,
      reason: "not_new_buyer",
      message: "That code is for first orders only.",
    };
  }

  if (
    rule.maxRedemptions !== null &&
    rule.maxRedemptions !== undefined &&
    (ctx.totalRedemptions ?? 0) >= rule.maxRedemptions
  ) {
    return { ok: false, reason: "limit_reached", message: "That code has been fully claimed." };
  }

  // Guests have no identity to count against, so a per-user limit can only
  // bind signed-in buyers. Codes that must be one-per-person should also
  // carry a total cap.
  const perUser = rule.perUserLimit ?? 1;
  if (ctx.userId && (ctx.userRedemptions ?? 0) >= perUser) {
    return { ok: false, reason: "already_used", message: "You've already used that code." };
  }

  if (rule.minSubtotalMinor && ctx.subtotalMinor < rule.minSubtotalMinor) {
    return {
      ok: false,
      reason: "below_minimum",
      message: "Your basket doesn't reach this code's minimum yet.",
    };
  }

  let amount: number;
  if (rule.kind === "percent") {
    amount = percentOff(ctx.subtotalMinor, rule.value);
    if (rule.maxDiscountMinor) amount = Math.min(amount, rule.maxDiscountMinor);
  } else {
    // A fixed amount is denominated in one currency; applying "₹500 off" to a
    // USD cart would silently hand out ~6x its value.
    if (rule.currency && rule.currency !== ctx.currency) {
      return {
        ok: false,
        reason: "currency_mismatch",
        message: `That code only applies to ${rule.currency} orders.`,
      };
    }
    amount = rule.value;
  }

  // Never exceed the goods value — a discount can zero the subtotal but must
  // not eat into shipping, duty or tax (which we owe onward regardless).
  amount = Math.min(amount, ctx.subtotalMinor);
  amount = Math.max(0, Math.floor(amount));

  if (amount === 0) {
    return { ok: false, reason: "no_effect", message: "That code doesn't change this basket." };
  }
  return { ok: true, amountMinor: amount };
}

/** Normalise buyer input: trim, uppercase, strip inner whitespace. */
export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Referral/discount code text. Ambiguous glyphs (I/O/0/1) are excluded so a
 * code read off a phone screen or said aloud survives the trip.
 */
export function generateCode(prefix: string, length = 6, random = Math.random): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  }
  return `${prefix.toUpperCase()}${out}`;
}
