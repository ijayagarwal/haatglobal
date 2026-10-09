import "server-only";

/**
 * Order access keys — who may open /orders/[orderNumber].
 *
 * Order numbers are sequential (lib/orders/order-number.ts), so the number
 * alone can't be the secret: anyone could walk HT-…-000001, 000002, … and
 * read buyers' emails, purchases and tracking. A tracking page now opens for
 *
 *   • the signed-in buyer who owns the order (or an admin), or
 *   • anyone holding the order's key — an HMAC of the order number that only
 *     the server can mint, handed to the buyer at checkout and in every
 *     order email. Guests (no account) rely on this.
 *
 * The key is derived from ORDER_LINK_SECRET, or — so a deploy needs no new
 * config — from the Supabase service-role key. Rotating either invalidates
 * emailed links; signed-in buyers are unaffected.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { getProfile } from "@/lib/auth/session";
import { env } from "@/lib/env";

const KEY_LENGTH = 32;

function linkSecret(): string {
  return env.ORDER_LINK_SECRET ?? `haat-order-link:${env.SUPABASE_SERVICE_ROLE_KEY}`;
}

export function orderAccessKey(orderNumber: string): string {
  return createHmac("sha256", linkSecret())
    .update(`order-link:v1:${orderNumber}`)
    .digest("base64url")
    .slice(0, KEY_LENGTH);
}

export function isValidOrderAccessKey(orderNumber: string, key: unknown): boolean {
  if (typeof key !== "string" || key.length !== KEY_LENGTH) return false;
  const expected = Buffer.from(orderAccessKey(orderNumber));
  const given = Buffer.from(key);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The tracking page, openable without signing in. Optional sub-path. */
export function orderTrackingPath(orderNumber: string, sub = ""): string {
  return `/orders/${orderNumber}${sub}?k=${orderAccessKey(orderNumber)}`;
}

export type OrderViewer = "owner" | "admin" | "link";

/**
 * Who is looking at this order, or null if they may not. An unclaimed
 * (guest) order also opens for a signed-in buyer whose email matches.
 */
export async function resolveOrderViewer(
  order: { orderNumber: string; userId: string | null; buyerEmail: string | null },
  key: unknown,
): Promise<{ viewer: OrderViewer | null; signedIn: boolean }> {
  const profile = await getProfile();
  if (profile) {
    if (order.userId === profile.id) return { viewer: "owner", signedIn: true };
    if (profile.type === "admin") return { viewer: "admin", signedIn: true };
    if (
      !order.userId &&
      order.buyerEmail &&
      profile.email?.toLowerCase() === order.buyerEmail.toLowerCase()
    ) {
      return { viewer: "owner", signedIn: true };
    }
  }
  if (isValidOrderAccessKey(order.orderNumber, key)) return { viewer: "link", signedIn: !!profile };
  return { viewer: null, signedIn: !!profile };
}
