/**
 * POST /api/v1/me/delete-request — GDPR Article 17 / DPDP §12.
 * Plan P6.C053.
 *
 * Self-service erasure. The caller (an authenticated buyer or
 * seller) requests deletion of their account and personal data.
 * We perform a soft-delete immediately so the user is signed out
 * and their data is no longer surfaced to public reads; a hard
 * purge runs after a 90-day legal-hold window so contested
 * refunds + tax records have time to close.
 *
 * The 90-day hold mirrors `softDeleteUser` in the admin path
 * (P6.C004) so the lifecycle is symmetric whether the user or
 * an admin initiates erasure.
 *
 * Audit trail: every self-deletion is written to `audit_logs`
 * with actor = the user themself, action = "user.self_delete".
 * Hard-purge later (separate cron) clears the row but keeps the
 * audit entry for accountability.
 *
 * Sellers with open contracts or pending payouts cannot
 * self-delete until those clear — the response surfaces the
 * specific blocker so they know what to resolve.
 *
 * Out of scope here: orders + RFQs that span multiple parties
 * are NOT deleted (legitimate-interest basis under GDPR Art.
 * 6(1)(f) / DPDP §6 — they are needed by the counter-party for
 * tax + dispute records). The buyer can still request hard
 * minimisation of the personal fields within those records
 * (name, address) once the legal-hold window elapses.
 */

import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { auditLogs, authSessions, orders, sellers, users } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { track } from "@/lib/observability/analytics";
import { captureException } from "@/lib/observability/capture";

const requestSchema = z.object({
  /**
   * Optional free-form reason — surfaced in the audit log so we
   * can spot patterns (e.g. duplicate-account requests). Not
   * required: users have a right to erasure without justifying it.
   */
  reason: z.string().max(500).optional(),
  /**
   * Required confirmation — the client must POST {confirm: true}
   * so an accidental fetch (e.g. browser prefetch) can't trigger
   * deletion. The UI surfaces an explicit dialog.
   */
  confirm: z.literal(true),
});

export async function POST(request: Request) {
  const profile = await requireUser("/account/security");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Set confirm:true to acknowledge erasure.",
      },
      { status: 400 },
    );
  }

  // ---------------------------------------------------------------
  // Pre-flight: is the user blocked from self-deleting?
  // ---------------------------------------------------------------

  // Open orders within the last 30 days — buyer side. Defensive
  // count of orders not yet delivered or refunded.
  const [openOrderRow] = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(orders)
    .where(
      and(
        eq(orders.userId, profile.id),
        sql`${orders.status} IN ('paid', 'processing', 'shipped')`,
      ),
    );
  const openOrders = Number(openOrderRow?.n ?? 0);
  if (openOrders > 0) {
    return NextResponse.json(
      {
        ok: false,
        reason: "open_orders",
        message:
          "You have orders in transit. Wait until they're delivered or cancelled before requesting erasure.",
      },
      { status: 409 },
    );
  }

  // Open seller obligations — pending payouts or contested refunds.
  const [sellerRow] = await db
    .select({ id: sellers.id, suspendedAt: sellers.suspendedAt })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (sellerRow) {
    // We don't introspect payout state here yet (BACKLOG). For now
    // we surface a generic seller-pending message so the user
    // contacts support to coordinate.
    return NextResponse.json(
      {
        ok: false,
        reason: "seller_account",
        message:
          "Seller accounts erase through support so we can close payouts cleanly. Reach out and we'll handle it.",
      },
      { status: 409 },
    );
  }

  // ---------------------------------------------------------------
  // Soft-delete + audit log
  // ---------------------------------------------------------------

  const now = new Date();
  try {
    await db.update(users).set({ deletedAt: now }).where(eq(users.id, profile.id));
    // "Your account is signed out" — make it true under Better Auth by
    // ending every session. Supabase mode skips it: there the auth tables
    // live only on the AWS database (migration 0065).
    if (env.AUTH_PROVIDER === "haat") {
      await db.delete(authSessions).where(eq(authSessions.userId, profile.id));
    }
    await db.insert(auditLogs).values({
      actorId: profile.id,
      action: "user.self_delete",
      targetType: "user",
      targetId: profile.id,
      payload: {
        reason: parsed.data.reason ?? null,
        // 90-day hard-purge target so support can confirm later.
        purgeAt: new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString(),
      },
    });
  } catch (err) {
    captureException(err, { area: "compliance", action: "self_delete" });
    return NextResponse.json(
      { ok: false, message: "Couldn't process erasure — please try again or contact support." },
      { status: 500 },
    );
  }

  log.info({ userId: profile.id }, "user requested self-deletion");
  track({
    event: "user_self_delete_requested",
    distinctId: profile.id,
    properties: { hasReason: Boolean(parsed.data.reason) },
  });

  return NextResponse.json({
    ok: true,
    message:
      "Erasure recorded. Your account is signed out and your data is no longer surfaced. The final purge runs after 90 days.",
    purgeAt: new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString(),
  });
}
