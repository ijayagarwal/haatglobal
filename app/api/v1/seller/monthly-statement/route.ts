/**
 * GET /api/v1/seller/monthly-statement?month=YYYY-MM — Plan P4.C073.
 *
 * Streams the seller's monthly statement PDF as an attachment.
 * Auth-gated to the calling seller's own sellerId; never leaks
 * another seller's data because the orchestrator scopes every query
 * by sellerId resolved from the session.
 */

import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers } from "@/lib/db/schema";
import { generateMonthlyStatement } from "@/lib/docs/monthly-statement";
import { buildMonthlyStatement } from "@/lib/seller/monthly-statement";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const profile = await requireSeller("/seller/payouts");
  const url = new URL(req.url);
  const month = url.searchParams.get("month");
  if (!month) {
    return NextResponse.json({ error: "missing month parameter (YYYY-MM)" }, { status: 400 });
  }

  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) {
    return NextResponse.json({ error: "seller record not found" }, { status: 404 });
  }

  const built = await buildMonthlyStatement(seller.id, month);
  if (!built.ok) {
    return NextResponse.json({ error: built.message }, { status: 400 });
  }

  const doc = await generateMonthlyStatement(built.input);
  return new NextResponse(doc.bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${doc.filename}"`,
    },
  });
}
