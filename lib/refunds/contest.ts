"use server";

/**
 * Seller contest action — Plan P4.C061.
 *
 * Within 48 hours of a refund-request resolution, the seller can
 * push back via the order detail page. The action:
 *   • Authorises (this seller owns the bundle)
 *   • Refuses if the 48h SLA window has lapsed
 *   • Refuses if the request isn't in a contest-eligible state
 *   • Stamps contestedAt + contestNote, flips status='contested'
 *   • Writes an audit-log row
 *   • Fires a notification email path (BACKLOG — log-only for now)
 *
 * Contesting does NOT roll back the buyer refund (it's already
 * settled with the PSP). Admin adjudicates compensation in
 * /admin/refunds (P4.C062-063).
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { refundRequests, sellers } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { recordRefundEvent } from "./audit";
import {
  isContestableStatus,
  isWithinContestWindow,
  REFUND_CONTEST_WINDOW_HOURS,
} from "./contest-window";

export type ContestRefundState = {
  ok: boolean;
  message?: string;
};

const contestSchema = z.object({
  refundRequestId: z.string().uuid(),
  contestNote: z.string().min(10, "Tell us why — at least 10 characters.").max(2_000),
});

export async function contestRefundRequest(
  _prev: ContestRefundState | undefined,
  form: FormData,
): Promise<ContestRefundState> {
  const parsed = contestSchema.safeParse({
    refundRequestId: form.get("refundRequestId"),
    contestNote: form.get("contestNote"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid contest." };
  }

  const profile = await requireSeller("/seller/orders");

  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) {
    return { ok: false, message: "Finish your seller signup first." };
  }

  const [request] = await db
    .select({
      id: refundRequests.id,
      status: refundRequests.status,
      sellerId: refundRequests.sellerId,
      createdAt: refundRequests.createdAt,
      orderId: refundRequests.orderId,
    })
    .from(refundRequests)
    .where(
      and(
        eq(refundRequests.id, parsed.data.refundRequestId),
        eq(refundRequests.sellerId, seller.id),
      ),
    )
    .limit(1);
  if (!request) {
    return { ok: false, message: "We can't find that request, or it isn't yours." };
  }
  if (request.status === "contested") {
    return { ok: true, message: "Already in admin review." };
  }
  if (!isContestableStatus(request.status)) {
    return {
      ok: false,
      message: `Can't contest a request that's ${request.status.replace(/_/g, " ")}.`,
    };
  }
  if (!isWithinContestWindow(request.createdAt)) {
    return {
      ok: false,
      message: `Contests must be filed within ${REFUND_CONTEST_WINDOW_HOURS} hours of the request.`,
    };
  }

  const now = new Date();
  await db
    .update(refundRequests)
    .set({
      status: "contested",
      contestedAt: now,
      contestNote: parsed.data.contestNote,
    })
    .where(eq(refundRequests.id, request.id));

  await recordRefundEvent({
    actorId: profile.id,
    refundRequestId: request.id,
    action: "refund.contest",
    payload: { noteLength: parsed.data.contestNote.length },
  });

  log.info(
    { refundRequestId: request.id, sellerId: seller.id, orderId: request.orderId },
    "refund contested — routed to admin queue",
  );

  // Notify ops + buyer that the request is under review. Templated
  // emails are BACKLOG; the admin queue is the durable surface.
  revalidatePath("/seller/orders");
  revalidatePath("/admin/refunds");
  return { ok: true, message: "Filed. Our team will weigh both sides within one business day." };
}
