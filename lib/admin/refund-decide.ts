"use server";

/**
 * Admin refund-decide action — Plan P4.C063, P4.C064.
 *
 * Three outcomes:
 *   • approve — admin sides with the buyer; the original refund (if
 *               not already settled) is dispatched; status='refunded'.
 *               If already settled, decision is recorded for audit.
 *   • deny    — admin sides with the seller; status='denied'. If a
 *               refund was already settled, the system flags an
 *               ops-reversal item (BACKLOG manual flow); no money
 *               movement happens here.
 *   • split   — admin issues a partial refund; status='refunded'
 *               with a refundedAmountMinor < lineAmountMinor.
 *
 * Every decision writes an audit-log row + (BACKLOG) emails both
 * parties. The admin role is enforced via `requireAdmin()`.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { refundRequests } from "@/lib/db/schema";
import { refundEscrowHold } from "@/lib/escrow/refund";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { recordRefundEvent } from "@/lib/refunds/audit";
import { recomputeAndApplyTier } from "@/lib/seller/tier-apply";

export type AdminDecideState = {
  ok: boolean;
  message?: string;
};

const decideSchema = z.object({
  refundRequestId: z.string().uuid(),
  decision: z.enum(["approve", "deny", "split"]),
  decisionNote: z.string().min(4).max(2_000),
  splitAmountMinor: z.coerce.number().int().min(1).optional(),
});

export async function decideRefundRequest(
  _prev: AdminDecideState | undefined,
  form: FormData,
): Promise<AdminDecideState> {
  const parsed = decideSchema.safeParse({
    refundRequestId: form.get("refundRequestId"),
    decision: form.get("decision"),
    decisionNote: form.get("decisionNote"),
    splitAmountMinor: form.get("splitAmountMinor") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid decision." };
  }

  const admin = await requireAdmin();
  const input = parsed.data;

  const [request] = await db
    .select({
      id: refundRequests.id,
      status: refundRequests.status,
      sellerId: refundRequests.sellerId,
      escrowHoldId: refundRequests.escrowHoldId,
      lineAmountMinor: refundRequests.lineAmountMinor,
      refundedAmountMinor: refundRequests.refundedAmountMinor,
      currency: refundRequests.currency,
    })
    .from(refundRequests)
    .where(eq(refundRequests.id, input.refundRequestId))
    .limit(1);
  if (!request) {
    return { ok: false, message: "Request not found." };
  }
  // Admin can decide on contested or pending requests; closed states
  // are terminal.
  if (
    request.status === "denied" ||
    request.status === "closed" ||
    (request.status === "refunded" && input.decision === "approve")
  ) {
    return { ok: false, message: `Can't ${input.decision} a ${request.status} request.` };
  }

  if (input.decision === "split") {
    if (!input.splitAmountMinor) {
      return { ok: false, message: "Provide a split amount in minor units." };
    }
    if (input.splitAmountMinor > request.lineAmountMinor) {
      return { ok: false, message: "Split can't exceed the original line amount." };
    }
  }

  // For approve / split, dispatch the (additional) refund via the
  // escrow helper if the hold still holds funds. If the request was
  // already auto-settled (Tier 1 keep-it), this is a no-op because
  // the hold has already flipped to 'refunded' — the helper detects.
  let refundedMinor: number | null = request.refundedAmountMinor;
  if (input.decision === "approve" || input.decision === "split") {
    const target =
      input.decision === "split" ? (input.splitAmountMinor as number) : request.lineAmountMinor;
    if (request.escrowHoldId) {
      const result = await refundEscrowHold({
        holdId: request.escrowHoldId,
        amountMinor: target,
        reason: "other",
      });
      if (result.ok) {
        refundedMinor = result.refundedMinor;
      } else if (result.reason !== "already_refunded") {
        // Hard fail: the admin sees the error, the row stays in
        // 'contested' so another admin can retry. We don't log a
        // decision when the provider rejected it.
        log.warn(
          { refundRequestId: request.id, reason: result.reason },
          "admin refund decision: provider refund failed",
        );
        return {
          ok: false,
          message: `Refund provider rejected: ${result.message}. Try again or reverse manually.`,
        };
      }
    }
  }

  const now = new Date();
  const nextStatus = input.decision === "deny" ? "denied" : "refunded";
  await db
    .update(refundRequests)
    .set({
      status: nextStatus,
      refundedAt: nextStatus === "refunded" ? now : null,
      refundedAmountMinor: refundedMinor,
    })
    .where(eq(refundRequests.id, request.id));

  await recordRefundEvent({
    actorId: admin.id,
    refundRequestId: request.id,
    action:
      input.decision === "approve"
        ? "refund.admin_approve"
        : input.decision === "deny"
          ? "refund.admin_deny"
          : "refund.admin_split",
    payload: {
      decisionNote: input.decisionNote,
      splitAmountMinor: input.splitAmountMinor ?? null,
      lineAmountMinor: request.lineAmountMinor,
      finalRefundedMinor: refundedMinor,
    },
  });

  log.info(
    {
      refundRequestId: request.id,
      decision: input.decision,
      adminId: admin.id,
      finalRefundedMinor: refundedMinor,
    },
    "admin refund decision recorded",
  );

  // Tier rollup recompute + evaluation (P5.C011). The refund just
  // moved this seller's refundRate — let the tier engine consider
  // a demotion warning or clear an outstanding warning.
  if (request.sellerId) {
    recomputeAndApplyTier(request.sellerId).catch((err) => {
      captureException(err, {
        tags: { area: "tier", trigger: "refund-resolved" },
        extra: { sellerId: request.sellerId },
      });
    });
  }

  // Notify both parties — BACKLOG templated emails. The admin queue
  // + the seller order detail page reflect the new state.
  revalidatePath("/admin/refunds");
  revalidatePath("/seller/orders");
  return { ok: true, message: `Decision recorded — request marked ${nextStatus}.` };
}
