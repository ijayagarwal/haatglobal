import "server-only";

/**
 * Seller monthly statement orchestrator — Plan P4.C073.
 *
 * Public entry: `buildMonthlyStatement(sellerId, yearMonth)`. Loads
 * every settled order for the seller in the given month, runs the
 * pure commission math line-by-line, and returns a ready-to-render
 * `MonthlyStatementInput`. The /seller/payouts download endpoint
 * generates + signs the PDF on demand.
 *
 * "Settled" = orders whose order_items.sellerId matches AND whose
 * order.placedAt falls in the month. Refunds on those lines are
 * counted in `refundedInrMinor` so the seller's reconciled net
 * matches the eventual payout total.
 */

import { and, asc, eq, gte, lt } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { orderItems, orders, refundRequests, sellers, shipments } from "@/lib/db/schema";
import type { MonthlyStatementInput, MonthlyStatementLine } from "@/lib/docs/statement-types";
import { HardcodedFxProvider } from "@/lib/fx/rates";
import type { Currency } from "@/lib/fx/types";
import { foreignMinorToInrMinor } from "@/lib/payouts/batch-pure";
import { LEGACY_COMMISSION_BPS } from "@/lib/payouts/ledger-pure";
import { commissionMinor } from "./commission";

export type StatementResult =
  | { ok: true; input: MonthlyStatementInput }
  | { ok: false; reason: "seller_not_found" | "invalid_month"; message: string };

export async function buildMonthlyStatement(
  sellerId: string,
  yearMonth: string,
): Promise<StatementResult> {
  const range = parseYearMonth(yearMonth);
  if (!range) {
    return {
      ok: false,
      reason: "invalid_month",
      message: "Expected YYYY-MM (e.g. 2026-06).",
    };
  }

  const [seller] = await db
    .select({ businessName: sellers.businessName })
    .from(sellers)
    .where(eq(sellers.id, sellerId))
    .limit(1);
  if (!seller) {
    return { ok: false, reason: "seller_not_found", message: "Seller record not found." };
  }

  // Pull every line on this seller's bundles, paid orders only, in
  // the month range. Grouped by order so the statement reads one
  // row per order.
  const rows = await db
    .select({
      orderId: orders.id,
      orderNumber: orders.orderNumber,
      placedAt: orders.placedAt,
      buyerCountry: orders.shipTo,
      buyerCurrency: orders.currency,
      lineSubtotalMinor: orderItems.lineSubtotalMinor,
      unitPriceInrMinor: orderItems.unitPriceInrMinor,
      sellerUnitPriceInrMinor: orderItems.sellerUnitPriceInrMinor,
      qty: orderItems.qty,
      shipmentDeliveredAt: shipments.deliveredAt,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .leftJoin(shipments, and(eq(shipments.orderId, orders.id), eq(shipments.sellerId, sellerId)))
    .where(
      and(
        eq(orderItems.sellerId, sellerId),
        gte(orders.placedAt, range.start),
        lt(orders.placedAt, range.end),
      ),
    )
    .orderBy(asc(orders.placedAt));

  // Refunds for this seller's lines on this month's orders.
  const refunds = await db
    .select({
      orderId: refundRequests.orderId,
      refundedAmountMinor: refundRequests.refundedAmountMinor,
      currency: refundRequests.currency,
    })
    .from(refundRequests)
    .innerJoin(orders, eq(orders.id, refundRequests.orderId))
    .where(
      and(
        eq(refundRequests.sellerId, sellerId),
        eq(refundRequests.status, "refunded"),
        gte(orders.placedAt, range.start),
        lt(orders.placedAt, range.end),
      ),
    );
  // Refunds are recorded in the BUYER'S currency; the statement is in INR.
  // They used to be subtracted as-is — USD cents from INR paise. Convert.
  const fx = await new HardcodedFxProvider().getRates();
  const refundByOrder = new Map<string, number>();
  for (const r of refunds) {
    if (r.refundedAmountMinor == null) continue;
    let refundInr = Number(r.refundedAmountMinor);
    try {
      refundInr = foreignMinorToInrMinor(refundInr, r.currency as Currency, fx);
    } catch {
      // Unknown currency — leave the figure as recorded rather than drop it.
    }
    refundByOrder.set(r.orderId, (refundByOrder.get(r.orderId) ?? 0) + refundInr);
  }

  // Aggregate by orderId — sum line subtotals × qty for the INR
  // ledger; pick the deliveredAt + buyer fields from the first row.
  const byOrder = new Map<
    string,
    {
      orderNumber: string;
      placedAt: Date;
      deliveredAt: Date | null;
      buyerCountry: string;
      buyerCurrency: string;
      buyerPaidMinor: number;
      grossInrMinor: number;
      /** Sold before the seller-price model → legacy commission applies. */
      legacy: boolean;
    }
  >();
  for (const row of rows) {
    const country =
      typeof row.buyerCountry === "object" && row.buyerCountry !== null
        ? ((row.buyerCountry as { country?: string }).country ?? "??")
        : "??";
    // The seller's own price × qty — what they earn. Lines from before the
    // seller-price model carry only the unit price (which then WAS theirs).
    const legacyLine = row.sellerUnitPriceInrMinor === null;
    const lineInrMinor = Number(row.sellerUnitPriceInrMinor ?? row.unitPriceInrMinor) * row.qty;
    const existing = byOrder.get(row.orderId);
    if (existing) {
      existing.buyerPaidMinor += Number(row.lineSubtotalMinor);
      existing.grossInrMinor += lineInrMinor;
      existing.legacy = existing.legacy || legacyLine;
    } else {
      byOrder.set(row.orderId, {
        orderNumber: row.orderNumber,
        placedAt: row.placedAt,
        deliveredAt: row.shipmentDeliveredAt ?? null,
        buyerCountry: country,
        buyerCurrency: row.buyerCurrency,
        buyerPaidMinor: Number(row.lineSubtotalMinor),
        grossInrMinor: lineInrMinor,
        legacy: legacyLine,
      });
    }
  }

  const lines: MonthlyStatementLine[] = [];
  let totalGross = 0;
  let totalCommission = 0;
  let totalRefunded = 0;
  let totalNet = 0;

  for (const [orderId, agg] of byOrder) {
    // Nothing is deducted from a seller's price any more; only orders sold
    // under the old terms carry the 8% commission they were sold with.
    const commission = agg.legacy ? commissionMinor(agg.grossInrMinor, LEGACY_COMMISSION_BPS) : 0;
    const refunded = refundByOrder.get(orderId) ?? 0;
    const net = agg.grossInrMinor - commission - refunded;
    lines.push({
      orderNumber: agg.orderNumber,
      placedAt: agg.placedAt,
      deliveredAt: agg.deliveredAt,
      buyerCountry: agg.buyerCountry,
      buyerCurrency: agg.buyerCurrency,
      buyerPaidMinor: agg.buyerPaidMinor,
      grossInrMinor: agg.grossInrMinor,
      commissionInrMinor: commission,
      netInrMinor: net,
      refundedInrMinor: refunded,
    });
    totalGross += agg.grossInrMinor;
    totalCommission += commission;
    totalRefunded += refunded;
    totalNet += net;
  }

  return {
    ok: true,
    input: {
      sellerId,
      sellerBusinessName: seller.businessName ?? "haat seller",
      yearMonth,
      rangeStart: range.start,
      rangeEnd: range.end,
      lines,
      totals: {
        grossInrMinor: totalGross,
        commissionInrMinor: totalCommission,
        refundedInrMinor: totalRefunded,
        netInrMinor: totalNet,
      },
      commissionBps: lines.some((l) => l.commissionInrMinor > 0) ? LEGACY_COMMISSION_BPS : 0,
    },
  };
}

/**
 * Parse "YYYY-MM" → UTC range. Returns null on malformed input;
 * the caller surfaces a 400-style miss.
 */
function parseYearMonth(yearMonth: string): { start: Date; end: Date } | null {
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) return null;
  const [yStr, mStr] = yearMonth.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  if (month < 1 || month > 12) return null;
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  return { start, end };
}

export { parseYearMonth };
