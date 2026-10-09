import "server-only";

/**
 * Ambassador earnings lifecycle — server-only.
 *
 *   createOrder ──► earnings PENDING (one row per order line and kind)
 *   escrow release for that seller ──► APPROVED (delivered, window passed)
 *   ambassador payout ──► PAID
 *   refund / cancellation before payout ──► REVERSED
 *
 * Every step is idempotent: the unique (order_item_id, kind) index stops a
 * retried order creating duplicates, and each transition only moves rows
 * that are still in the state it expects.
 */

import { and, eq, inArray, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/lib/db/client";
import { rowsOf } from "@/lib/db/rows";
import { ambassadorEarnings, ambassadors, users } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/i18n/format";
import { log } from "@/lib/log";
import { createNotification } from "@/lib/notifications/create";
import { captureException } from "@/lib/observability/capture";
import { getSettings } from "@/lib/settings";
import { commissionBpsFor } from "./queries";
import {
  AMBASSADOR_COOKIE,
  isSelfReferral,
  isWithinAttributionWindow,
  lineEarnings,
  parseAttributionCookie,
} from "./rules";

export type AttributedAmbassador = {
  id: string;
  userId: string;
  commissionBps: number;
};

/**
 * The ambassador a checkout is attributed to via their link cookie, or null.
 * Refuses: no/expired cookie, unknown or inactive ambassador, the programme
 * switched off, and self-referral (the ambassador buying for themselves —
 * by account or by email).
 */
export async function resolveLinkAttribution(input: {
  buyerUserId: string | null;
  buyerEmail: string;
}): Promise<AttributedAmbassador | null> {
  try {
    const settings = await getSettings("ambassadors");
    if (!settings.enabled) return null;
    const jar = await cookies();
    const parsed = parseAttributionCookie(jar.get(AMBASSADOR_COOKIE)?.value);
    if (!parsed || !isWithinAttributionWindow(parsed.issuedAt, settings.cookieDays)) return null;

    const [row] = await db
      .select({
        id: ambassadors.id,
        userId: ambassadors.userId,
        status: ambassadors.status,
        override: ambassadors.commissionBpsOverride,
        email: users.email,
      })
      .from(ambassadors)
      .innerJoin(users, eq(users.id, ambassadors.userId))
      .where(eq(ambassadors.code, parsed.code))
      .limit(1);
    if (!row || row.status !== "active") return null;
    if (isSelfReferral(row, input)) {
      log.info({ ambassadorId: row.id }, "ambassador attribution skipped: self-referral");
      return null;
    }
    return {
      id: row.id,
      userId: row.userId,
      commissionBps: commissionBpsFor(
        { commissionBpsOverride: row.override },
        settings.commissionBps,
      ),
    };
  } catch (err) {
    // Attribution is never worth failing a paid order over.
    captureException(err, { tags: { area: "ambassadors", action: "resolve-attribution" } });
    return null;
  }
}

export type EarningLineInput = {
  orderItemId: string;
  sellerId: string;
  qty: number;
  sellerUnitInrMinor: number;
  /** Resale line: its link + reseller (already validated). */
  resale: {
    linkId: string;
    ambassadorId: string;
    ambassadorUserId: string;
    marginUnitInrMinor: number;
  } | null;
};

export type NewEarning = typeof ambassadorEarnings.$inferInsert;

/**
 * Earnings for one order — pure apart from the settings read. A resale line
 * earns its reseller the commission AND their margin; any other line earns
 * the link-attributed ambassador the commission. Nothing for self-purchases.
 */
export async function buildOrderEarnings(input: {
  orderId: string;
  lines: EarningLineInput[];
  linkAmbassador: AttributedAmbassador | null;
  buyer: { buyerUserId: string | null; buyerEmail: string };
  discountShare: number;
}): Promise<NewEarning[]> {
  const settings = await getSettings("ambassadors");
  if (!settings.enabled) return [];

  // Resale ambassadors' rates (override or programme default).
  const resaleIds = Array.from(
    new Set(input.lines.map((l) => l.resale?.ambassadorId).filter((v): v is string => !!v)),
  );
  const overrides = new Map<string, { bps: number; email: string | null }>();
  if (resaleIds.length > 0) {
    const rows = await db
      .select({
        id: ambassadors.id,
        override: ambassadors.commissionBpsOverride,
        email: users.email,
      })
      .from(ambassadors)
      .innerJoin(users, eq(users.id, ambassadors.userId))
      .where(inArray(ambassadors.id, resaleIds));
    for (const r of rows) {
      overrides.set(r.id, {
        bps: commissionBpsFor({ commissionBpsOverride: r.override }, settings.commissionBps),
        email: r.email,
      });
    }
  }

  const out: NewEarning[] = [];
  for (const line of input.lines) {
    if (line.resale) {
      const info = overrides.get(line.resale.ambassadorId);
      if (
        !info ||
        isSelfReferral({ userId: line.resale.ambassadorUserId, email: info.email }, input.buyer)
      ) {
        continue;
      }
      const e = lineEarnings({
        qty: line.qty,
        sellerUnitInrMinor: line.sellerUnitInrMinor,
        resaleMarginUnitInrMinor: line.resale.marginUnitInrMinor,
        commissionBps: info.bps,
        discountShare: input.discountShare,
      });
      if (e.commissionInrMinor > 0) {
        out.push({
          ambassadorId: line.resale.ambassadorId,
          orderId: input.orderId,
          orderItemId: line.orderItemId,
          sellerId: line.sellerId,
          resaleLinkId: line.resale.linkId,
          kind: "commission",
          baseInrMinor: e.commissionBaseInrMinor,
          rateBps: info.bps,
          amountInrMinor: e.commissionInrMinor,
          status: "pending",
        });
      }
      if (e.resaleMarginInrMinor > 0) {
        out.push({
          ambassadorId: line.resale.ambassadorId,
          orderId: input.orderId,
          orderItemId: line.orderItemId,
          sellerId: line.sellerId,
          resaleLinkId: line.resale.linkId,
          kind: "resale_margin",
          baseInrMinor: null,
          rateBps: null,
          amountInrMinor: e.resaleMarginInrMinor,
          status: "pending",
        });
      }
      continue;
    }
    if (!input.linkAmbassador) continue;
    const e = lineEarnings({
      qty: line.qty,
      sellerUnitInrMinor: line.sellerUnitInrMinor,
      resaleMarginUnitInrMinor: 0,
      commissionBps: input.linkAmbassador.commissionBps,
      discountShare: input.discountShare,
    });
    if (e.commissionInrMinor > 0) {
      out.push({
        ambassadorId: input.linkAmbassador.id,
        orderId: input.orderId,
        orderItemId: line.orderItemId,
        sellerId: line.sellerId,
        kind: "commission",
        baseInrMinor: e.commissionBaseInrMinor,
        rateBps: input.linkAmbassador.commissionBps,
        amountInrMinor: e.commissionInrMinor,
        status: "pending",
      });
    }
  }
  return out;
}

/** Tell each ambassador what an order just earned them (pending). */
export async function notifyNewEarnings(
  earnings: NewEarning[],
  orderNumber: string,
): Promise<void> {
  const byAmbassador = new Map<string, number>();
  for (const e of earnings) {
    byAmbassador.set(e.ambassadorId, (byAmbassador.get(e.ambassadorId) ?? 0) + e.amountInrMinor);
  }
  if (byAmbassador.size === 0) return;
  try {
    const rows = await db
      .select({ id: ambassadors.id, userId: ambassadors.userId })
      .from(ambassadors)
      .where(inArray(ambassadors.id, Array.from(byAmbassador.keys())));
    for (const r of rows) {
      const amount = byAmbassador.get(r.id) ?? 0;
      void createNotification({
        userId: r.userId,
        kind: "ambassador_earning",
        title: `You earned ${formatCurrency(amount, "INR", { fromMinor: true })} on a new order`,
        body: "It's confirmed once the piece is delivered and the buyer's window closes.",
        href: "/ambassador/earnings",
        dedupeKey: `earning:${orderNumber}:${r.id}`,
      });
    }
  } catch (err) {
    captureException(err, { tags: { area: "ambassadors", action: "notify-earning" } });
  }
}

/**
 * Escrow released for (order, seller) → the earnings on that seller's lines
 * are now safe: delivered, and the buyer's window passed without a refund.
 */
export async function approveEarningsForReleasedHolds(
  holds: Array<{ orderId: string; sellerId: string | null }>,
): Promise<number> {
  let approved = 0;
  try {
    for (const h of holds) {
      if (!h.sellerId) continue;
      const rows = await db
        .update(ambassadorEarnings)
        .set({ status: "approved", approvedAt: new Date() })
        .where(
          and(
            eq(ambassadorEarnings.orderId, h.orderId),
            eq(ambassadorEarnings.sellerId, h.sellerId),
            eq(ambassadorEarnings.status, "pending"),
          ),
        )
        .returning({ id: ambassadorEarnings.id });
      approved += rows.length;
    }
  } catch (err) {
    // Missing tables before the migration, or a blip — the daily run will
    // catch any hold it missed via approvePendingForReleasedHolds.
    captureException(err, { tags: { area: "ambassadors", action: "approve" } });
  }
  if (approved > 0) log.info({ approved }, "ambassador earnings approved");
  return approved;
}

/**
 * Safety net for the daily run: approve any pending earning whose seller
 * hold has already been released (e.g. released by a path that didn't call
 * the hook, or a hook call that failed).
 */
export async function approvePendingForReleasedHolds(): Promise<number> {
  try {
    const result = await db.execute(sql`
      UPDATE ambassador_earnings e
         SET status = 'approved', approved_at = now(), updated_at = now()
        FROM escrow_holds h
       WHERE e.status = 'pending'
         AND h.order_id = e.order_id
         AND h.seller_id = e.seller_id
         AND h.status = 'released'
      RETURNING e.id`);
    return rowsOf(result).length;
  } catch (err) {
    captureException(err, { tags: { area: "ambassadors", action: "approve-sweep" } });
    return 0;
  }
}

/**
 * Order refunded or cancelled → unpaid earnings on it go away. Scoped to one
 * seller's lines when only that seller's bundle was refunded. Paid earnings
 * are left alone (a claw-back is an admin adjustment, made deliberately).
 */
export async function reverseEarnings(input: {
  orderId: string;
  sellerId?: string | null;
  reason: string;
}): Promise<number> {
  try {
    const conditions = [
      eq(ambassadorEarnings.orderId, input.orderId),
      inArray(ambassadorEarnings.status, ["pending", "approved"]),
      sql`${ambassadorEarnings.payoutId} IS NULL`,
    ];
    if (input.sellerId) conditions.push(eq(ambassadorEarnings.sellerId, input.sellerId));
    const rows = await db
      .update(ambassadorEarnings)
      .set({
        status: "reversed",
        reversedAt: new Date(),
        reverseReason: input.reason.slice(0, 300),
      })
      .where(and(...conditions))
      .returning({ id: ambassadorEarnings.id });
    if (rows.length > 0)
      log.info({ ...input, reversed: rows.length }, "ambassador earnings reversed");
    return rows.length;
  } catch (err) {
    captureException(err, { tags: { area: "ambassadors", action: "reverse" }, extra: input });
    return 0;
  }
}
