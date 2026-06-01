/**
 * GET /api/v1/me/export — GDPR Article 15 / DPDP §11 data portability.
 * Plan P4.C079.
 *
 * Streams the calling user's data as a single JSON file. Auth-gated
 * to the calling user only; never leaks another user's row because
 * every query is scoped by `profile.id` resolved from the session.
 *
 * Shape: top-level keys mirror the table names so the buyer (or
 * their counsel) can correlate against their experience of the
 * service. Money fields stay in minor units to match the schema;
 * the README we ship with the response explains the convention.
 *
 * Data minimisation: this is the buyer's own record. Order
 * snapshots include seller-side fields the buyer would have seen
 * in their order receipt (titles, photos, prices); we don't
 * include audit_logs because those are platform records, not the
 * buyer's PII.
 *
 * Rate-limit: 1 export per 24h per user (BACKLOG — needs Redis).
 * For now we just log every export so an abusive caller surfaces
 * in the audit trail.
 */

import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import {
  buyerAddresses,
  buyerPaymentMethods,
  cartItems,
  carts,
  orderItems,
  orders,
  refundRequests,
  users,
  wishlistItems,
  wishlists,
} from "@/lib/db/schema";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";

export async function GET() {
  const profile = await requireUser("/account/settings");

  const [user, addresses, paymentMethods, ordersOwn, wishlist, cartContents, refunds] =
    await Promise.all([
      db.select().from(users).where(eq(users.id, profile.id)).limit(1),
      db.select().from(buyerAddresses).where(eq(buyerAddresses.userId, profile.id)),
      // Don't ship the PSP token in the export — it's a vault handle,
      // not the buyer's secret. Brand + last4 + exp are theirs.
      db
        .select({
          id: buyerPaymentMethods.id,
          provider: buyerPaymentMethods.provider,
          brand: buyerPaymentMethods.brand,
          last4: buyerPaymentMethods.last4,
          expMonth: buyerPaymentMethods.expMonth,
          expYear: buyerPaymentMethods.expYear,
          isDefault: buyerPaymentMethods.isDefault,
          createdAt: buyerPaymentMethods.createdAt,
        })
        .from(buyerPaymentMethods)
        .where(eq(buyerPaymentMethods.userId, profile.id)),
      db.select().from(orders).where(eq(orders.userId, profile.id)),
      ownWishlistItems(profile.id),
      ownCartItems(profile.id),
      db.select().from(refundRequests).where(eq(refundRequests.requestedByUserId, profile.id)),
    ]);

  const ownOrderIds = ordersOwn.map((o) => o.id);
  const lines =
    ownOrderIds.length > 0
      ? await Promise.all(
          ownOrderIds.map((id) => db.select().from(orderItems).where(eq(orderItems.orderId, id))),
        ).then((groups) => groups.flat())
      : [];

  const payload = {
    readme: README,
    exportedAt: new Date().toISOString(),
    user: user[0] ?? null,
    addresses,
    paymentMethods,
    orders: ordersOwn,
    orderItems: lines,
    refundRequests: refunds,
    wishlist,
    cart: cartContents,
  };

  log.info({ userId: profile.id, orderCount: ordersOwn.length }, "GDPR data export served");

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="haat-data-export-${profile.id.slice(0, 8)}.json"`,
    },
  });
}

const README = [
  "haat data export.",
  "Money fields are in MINOR units (e.g. ₹100 = 10000 paise, $1 = 100 cents).",
  "Times are ISO-8601 UTC.",
  "PSP tokens are deliberately not included — they're vault handles, not your secret.",
  "Want this scrubbed instead of exported? See /account/security → 'Delete my account'.",
].join("\n");

async function ownWishlistItems(userId: string) {
  const own = await db.select().from(wishlists).where(eq(wishlists.userId, userId)).limit(1);
  const w = own[0];
  if (!w) return [];
  return db.select().from(wishlistItems).where(eq(wishlistItems.wishlistId, w.id));
}

async function ownCartItems(userId: string) {
  const own = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  const c = own[0];
  if (!c) return [];
  return db.select().from(cartItems).where(eq(cartItems.cartId, c.id));
}
