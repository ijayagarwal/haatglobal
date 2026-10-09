"use server";

/**
 * Refund-request actions — Plan P4.C057, P4.C059.
 *
 * `submitRefundRequest` is the buyer's entry point: validates inputs,
 * resolves the affected line + bundle, runs the Smart Returns router,
 * persists the request, and (when the resolution auto-approves)
 * dispatches the refund immediately via the existing escrow refund
 * helper. Dual-party emails are fire-and-forget.
 *
 * The action lives behind `getProfile()` + an order-ownership check
 * so a malicious caller can't refund someone else's order — guests
 * are matched by buyer email, signed-in buyers by `users.id`.
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getProfile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { escrowHolds, orderItems, orders, refundRequests, sellers, users } from "@/lib/db/schema";
import { refundEscrowHold } from "@/lib/escrow/refund";
import { getFxProvider } from "@/lib/fx";
import { convertMinor } from "@/lib/fx/rates";
import type { Currency } from "@/lib/fx/types";
import { log } from "@/lib/log";
import { track } from "@/lib/observability/analytics";
import { captureException } from "@/lib/observability/capture";
import { isValidOrderAccessKey } from "@/lib/orders/access-key";
import { recordRefundEvent } from "./audit";
import { refundedAmountMinor, routeRefund } from "./routing";
import type { RefundReason } from "./types";

export type SubmitRefundState = {
  ok: boolean;
  message?: string;
  requestId?: string;
  /** What the buyer should see post-submit ("Refund issued" vs. "Awaiting seller"). */
  resolution?: "keep_it_refund" | "partial_refund" | "full_refund_return" | "awaiting_review";
};

const submitSchema = z.object({
  orderNumber: z.string().min(1),
  orderItemId: z.string().uuid(),
  reason: z.enum([
    "damaged_in_transit",
    "wrong_item",
    "not_as_described",
    "never_arrived",
    "other",
  ]),
  note: z.string().max(2_000).optional(),
  /** Public URLs of buyer-uploaded photos (already in Supabase Storage). */
  photoUrls: z.array(z.string().url()).max(4).default([]),
});

export async function submitRefundRequest(
  _prev: SubmitRefundState | undefined,
  form: FormData,
): Promise<SubmitRefundState> {
  const parsed = submitSchema.safeParse({
    orderNumber: form.get("orderNumber"),
    orderItemId: form.get("orderItemId"),
    reason: form.get("reason"),
    note: form.get("note") ?? undefined,
    photoUrls: form.getAll("photoUrls").map(String),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid request." };
  }
  const input = parsed.data;

  // Resolve the order + item + bundle.
  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      currency: orders.currency,
      buyerEmail: orders.buyerEmail,
      userId: orders.userId,
    })
    .from(orders)
    .where(eq(orders.orderNumber, input.orderNumber))
    .limit(1);
  if (!order) {
    return { ok: false, message: "We can't find that order." };
  }

  // Ownership: signed-in user matches userId; or, for a guest order
  // (userId null), a signed-in user whose email matches, or the order's
  // access key from the buyer's order email (lib/orders/access-key.ts).
  const profile = await getProfile();
  if (order.userId) {
    if (!profile || profile.id !== order.userId) {
      return { ok: false, message: "Sign in to manage this order." };
    }
  } else if (profile && profile.email === order.buyerEmail) {
    // Guest order claimed by its buyer's account.
  } else if (!isValidOrderAccessKey(order.orderNumber, form.get("k"))) {
    return {
      ok: false,
      message: profile
        ? "This order belongs to a different account."
        : "Open this order from the link in your order email to file a request.",
    };
  }

  const [item] = await db
    .select({
      id: orderItems.id,
      sellerId: orderItems.sellerId,
      lineSubtotalMinor: orderItems.lineSubtotalMinor,
    })
    .from(orderItems)
    .where(and(eq(orderItems.id, input.orderItemId), eq(orderItems.orderId, order.id)))
    .limit(1);
  if (!item) {
    return { ok: false, message: "That item isn't on this order." };
  }
  if (!item.sellerId) {
    return { ok: false, message: "Seller of record is missing on this line — contact support." };
  }

  // Refund-amount math is in BUYER currency; the router needs
  // USD-equivalent to pick a tier.
  const fxSnapshot = await getFxProvider().getRates();
  const lineUsdEquivalentMinor = convertMinor(
    Number(item.lineSubtotalMinor),
    order.currency as Currency,
    "USD",
    fxSnapshot,
  );
  const decision = routeRefund({
    lineUsdEquivalentMinor,
    reason: input.reason as RefundReason,
  });
  const refundedMinor = refundedAmountMinor(Number(item.lineSubtotalMinor), decision);

  // Find the per-seller escrow hold for this bundle (so the refund
  // action has a target to flip).
  const [hold] = await db
    .select({ id: escrowHolds.id, status: escrowHolds.status })
    .from(escrowHolds)
    .where(and(eq(escrowHolds.orderId, order.id), eq(escrowHolds.sellerId, item.sellerId)))
    .limit(1);

  // Persist the request.
  const [inserted] = await db
    .insert(refundRequests)
    .values({
      orderId: order.id,
      orderItemId: item.id,
      sellerId: item.sellerId,
      requestedByUserId: profile?.id ?? null,
      escrowHoldId: hold?.id ?? null,
      reason: input.reason as RefundReason,
      note: input.note,
      tier: decision.tier,
      resolution: decision.resolution,
      lineAmountMinor: Number(item.lineSubtotalMinor),
      refundedAmountMinor: decision.autoApprove ? refundedMinor : null,
      currency: order.currency,
      photoUrls: input.photoUrls,
      status: decision.autoApprove ? "approved" : "pending",
    })
    .returning({ id: refundRequests.id });
  if (!inserted) {
    return { ok: false, message: "Couldn't save your request — please try again." };
  }

  log.info(
    {
      requestId: inserted.id,
      orderNumber: order.orderNumber,
      reason: input.reason,
      tier: decision.tier,
      resolution: decision.resolution,
      autoApprove: decision.autoApprove,
      refundedMinor,
    },
    "refund request submitted",
  );

  await recordRefundEvent({
    actorId: profile?.id ?? null,
    refundRequestId: inserted.id,
    action: "refund.submit",
    payload: {
      orderNumber: order.orderNumber,
      reason: input.reason,
      tier: decision.tier,
      resolution: decision.resolution,
      autoApprove: decision.autoApprove,
    },
  });

  track({
    event: "refund_requested",
    distinctId: profile?.id ?? null,
    properties: {
      orderNumber: order.orderNumber,
      reason: input.reason,
      tier: decision.tier,
      resolution: decision.resolution,
      autoApprove: decision.autoApprove,
    },
  });

  // Dispatch the refund inline for auto-approved decisions. Two
  // resolutions need the provider call now (keep_it_refund + partial),
  // full_refund_return waits for the buyer to send the item back so
  // there's a return-window between submit + refund.
  if (
    decision.autoApprove &&
    (decision.resolution === "keep_it_refund" || decision.resolution === "partial_refund") &&
    hold &&
    hold.status === "held"
  ) {
    try {
      const result = await refundEscrowHold({
        holdId: hold.id,
        amountMinor: refundedMinor,
        reason: "requested_by_customer",
      });
      if (result.ok) {
        await db
          .update(refundRequests)
          .set({ status: "refunded", refundedAt: new Date() })
          .where(eq(refundRequests.id, inserted.id));
        log.info({ requestId: inserted.id, refundId: result.refundId }, "refund dispatched");
        await recordRefundEvent({
          actorId: profile?.id ?? null,
          refundRequestId: inserted.id,
          action: "refund.auto_dispatch",
          payload: {
            refundId: result.refundId,
            refundedMinor: result.refundedMinor,
          },
        });
      } else {
        log.warn(
          { requestId: inserted.id, reason: result.reason },
          "refund request approved but provider refund failed — admin queue picks it up",
        );
      }
    } catch (err) {
      captureException(err, {
        tags: { area: "refunds", action: "submit" },
        extra: { requestId: inserted.id },
      });
    }
  }

  // Fire-and-forget seller notification email so they see the
  // request in their dashboard within seconds rather than next nightly
  // digest. Buyer doesn't need a confirmation email — the page
  // shows the resolution inline.
  notifySellerOfRefundRequest(item.sellerId, order.orderNumber, input.reason).catch((err) => {
    captureException(err, { tags: { area: "email", template: "seller-refund-request" } });
  });

  revalidatePath(`/orders/${order.orderNumber}`);

  return {
    ok: true,
    requestId: inserted.id,
    resolution: decision.autoApprove ? decision.resolution : "awaiting_review",
    message: resolutionMessage(decision.autoApprove ? decision.resolution : null),
  };
}

function resolutionMessage(
  resolution: "keep_it_refund" | "partial_refund" | "full_refund_return" | null,
): string {
  switch (resolution) {
    case "keep_it_refund":
      return "Refund approved. You'll see the funds back on your card within 3 business days. Keep the item.";
    case "partial_refund":
      return "Partial refund approved. Funds back on your card within 3 business days.";
    case "full_refund_return":
      return "Return label coming via email within one business day. Full refund issues once the carrier confirms pickup.";
    default:
      return "We've logged your request. Our team will review within one business day.";
  }
}

async function notifySellerOfRefundRequest(
  sellerId: string,
  orderNumber: string,
  reason: RefundReason,
): Promise<void> {
  // Minimal seller-side notification — full templated email is
  // BACKLOG. We log here so /seller/orders surfaces the request
  // in its Issues tab via the existing shipment status query.
  const [sellerUser] = await db
    .select({ email: users.email, name: users.name })
    .from(sellers)
    .innerJoin(users, eq(users.id, sellers.userId))
    .where(eq(sellers.id, sellerId))
    .limit(1);
  if (!sellerUser?.email) return;
  log.info(
    { sellerEmail: sellerUser.email, orderNumber, reason },
    "seller notification: refund request submitted",
  );
}
