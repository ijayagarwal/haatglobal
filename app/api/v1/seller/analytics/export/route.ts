/**
 * GET /api/v1/seller/analytics/export — Plan P5.C074.
 *
 * Returns a CSV of the seller's analytics for the requested window.
 * Auth + tenant gate: must be authed as a seller; the export is
 * scoped to the seller's own products + RFQ quotes.
 *
 * Query params mirror /seller/analytics: window=7d|30d|90d|custom,
 * from=YYYY-MM-DD, to=YYYY-MM-DD.
 */

import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers } from "@/lib/db/schema";
import { analyticsCsvFilename, buildAnalyticsCsv } from "@/lib/seller/analytics-csv";
import { loadAnalyticsOverview, loadProductBreakdown } from "@/lib/seller/analytics-queries";
import { parseAnalyticsWindow } from "@/lib/seller/analytics-window";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const profile = await requireSeller("/seller/analytics");
  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) {
    return NextResponse.json({ error: "seller_not_found" }, { status: 404 });
  }

  const sp = req.nextUrl.searchParams;
  const window = parseAnalyticsWindow({
    window: sp.get("window") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
  });

  const [overview, breakdown] = await Promise.all([
    loadAnalyticsOverview({ sellerId: seller.id, start: window.start, end: window.end }),
    loadProductBreakdown({ sellerId: seller.id, start: window.start, end: window.end }),
  ]);

  const csv = buildAnalyticsCsv({ window, overview, breakdown });
  const filename = analyticsCsvFilename(window);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      // Don't cache — every export is a point-in-time snapshot.
      "cache-control": "no-store",
    },
  });
}
