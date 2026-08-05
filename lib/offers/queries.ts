import "server-only";

/**
 * Discount lookups — the DB half of the discount engine.
 *
 * The maths lives in `discount-math.ts` (pure, tested); this module only
 * gathers the counts that maths needs. Keeping them apart means the rules
 * are verifiable without a database and identical in the checkout preview
 * and the order transaction.
 */

import { and, count, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { discountCodes, discountRedemptions, orders } from "@/lib/db/schema";
import {
  type DiscountContext,
  type DiscountOutcome,
  evaluateDiscount,
  normalizeCode,
} from "./discount-math";

export type ResolvedDiscount = {
  id: string;
  code: string;
  amountMinor: number;
};

export type ApplyDiscountResult =
  | { ok: true; discount: ResolvedDiscount }
  | { ok: false; message: string };

/**
 * Resolve a buyer-typed code against a cart. Used by both the checkout
 * preview and createOrder — same inputs, same answer, so the number the
 * buyer agreed to is the number that gets written.
 */
export async function resolveDiscountForCart(input: {
  code: string;
  subtotalMinor: number;
  currency: string;
  userId?: string | null;
}): Promise<ApplyDiscountResult> {
  const code = normalizeCode(input.code);
  if (code.length === 0) return { ok: false, message: "Enter a code." };

  const [row] = await db.select().from(discountCodes).where(eq(discountCodes.code, code)).limit(1);
  // Same answer for "no such code" as for a code they can't use, so the
  // form isn't an oracle for guessing live promo codes.
  if (!row) return { ok: false, message: "That code isn't valid." };

  const [totals] = await db
    .select({ n: count() })
    .from(discountRedemptions)
    .where(eq(discountRedemptions.discountCodeId, row.id));

  let userRedemptions = 0;
  let buyerPaidOrderCount = 0;
  if (input.userId) {
    const [mine] = await db
      .select({ n: count() })
      .from(discountRedemptions)
      .where(
        and(
          eq(discountRedemptions.discountCodeId, row.id),
          eq(discountRedemptions.userId, input.userId),
        ),
      );
    userRedemptions = mine?.n ?? 0;

    // "First order only" means first order that actually went through — an
    // abandoned `pending` order shouldn't burn the welcome offer, and a
    // cancelled/refunded one shouldn't either.
    const [paid] = await db
      .select({ n: count() })
      .from(orders)
      .where(
        and(
          eq(orders.userId, input.userId),
          inArray(orders.status, ["paid", "processing", "shipped", "delivered"]),
        ),
      );
    buyerPaidOrderCount = paid?.n ?? 0;
  }

  const ctx: DiscountContext = {
    subtotalMinor: input.subtotalMinor,
    currency: input.currency,
    userId: input.userId ?? null,
    buyerPaidOrderCount,
    totalRedemptions: totals?.n ?? 0,
    userRedemptions,
  };

  const outcome: DiscountOutcome = evaluateDiscount(
    {
      kind: row.kind,
      value: row.value,
      currency: row.currency,
      minSubtotalMinor: row.minSubtotalMinor,
      maxDiscountMinor: row.maxDiscountMinor,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      maxRedemptions: row.maxRedemptions,
      perUserLimit: row.perUserLimit,
      newBuyersOnly: row.newBuyersOnly,
      assignedUserId: row.assignedUserId,
      active: row.active,
    },
    ctx,
  );

  if (!outcome.ok) return { ok: false, message: outcome.message };
  return { ok: true, discount: { id: row.id, code: row.code, amountMinor: outcome.amountMinor } };
}
