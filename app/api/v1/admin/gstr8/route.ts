/**
 * GET /api/v1/admin/gstr8?month=YYYY-MM — Plan P4.C077.
 *
 * Streams the month's TCS ledger as a GSTR-8-shaped CSV. Admin-only.
 * Ops downloads + hands to the CA / uploads to the GSTN portal.
 */

import { and, asc, eq, gte, lt } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orders, taxLedger } from "@/lib/db/schema";
import { parseYearMonth } from "@/lib/seller/monthly-statement";
import { rowsToCsv, toGstr8Row } from "@/lib/tax/gstr8";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  await requireAdmin();

  const url = new URL(req.url);
  const month = url.searchParams.get("month");
  if (!month) {
    return NextResponse.json({ error: "missing month parameter (YYYY-MM)" }, { status: 400 });
  }
  const range = parseYearMonth(month);
  if (!range) {
    return NextResponse.json({ error: "month must be YYYY-MM (e.g. 2026-06)" }, { status: 400 });
  }

  const rows = await db
    .select({
      taxableInrMinor: taxLedger.taxableInrMinor,
      tcsInrMinor: taxLedger.tcsInrMinor,
      sellerGstinSnapshot: taxLedger.sellerGstinSnapshot,
      sellerId: taxLedger.sellerId,
      accruedAt: taxLedger.accruedAt,
      orderNumber: orders.orderNumber,
      shipTo: orders.shipTo,
    })
    .from(taxLedger)
    .innerJoin(orders, eq(orders.id, taxLedger.orderId))
    .where(and(gte(taxLedger.accruedAt, range.start), lt(taxLedger.accruedAt, range.end)))
    .orderBy(asc(taxLedger.accruedAt));

  const csvRows = rows.map((r) =>
    toGstr8Row({
      ledger: {
        taxableInrMinor: r.taxableInrMinor,
        tcsInrMinor: r.tcsInrMinor,
        sellerGstinSnapshot: r.sellerGstinSnapshot,
        sellerId: r.sellerId,
        accruedAt: r.accruedAt,
      },
      orderNumber: r.orderNumber,
      destinationCountry:
        typeof r.shipTo === "object" && r.shipTo !== null
          ? ((r.shipTo as { country?: string }).country ?? "")
          : "",
    }),
  );

  const csv = rowsToCsv(csvRows);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="gstr8-${month}.csv"`,
    },
  });
}
