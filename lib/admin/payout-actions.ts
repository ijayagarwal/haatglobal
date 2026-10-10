"use server";

/**
 * Admin payout + escrow actions — the levers on /admin/payouts.
 *
 * Every action re-checks requireAdmin (server actions are public endpoints),
 * validates its input, writes an audit row, and returns a typed result the
 * console renders inline. Money only moves through lib/payouts/batch.ts.
 */

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { approveEarningsForReleasedHolds } from "@/lib/ambassadors/lifecycle";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { auditLogs, escrowHolds } from "@/lib/db/schema";
import { releaseEligibleHolds } from "@/lib/escrow/release";
import { formatCurrency } from "@/lib/i18n/format";
import { createSellerPayout, retryPayout, runPayoutBatch } from "@/lib/payouts/batch";

export type AdminActionState = { ok: boolean; message: string } | null;

function done(message: string): AdminActionState {
  revalidatePath("/admin/payouts");
  revalidatePath("/admin");
  return { ok: true, message };
}

const recordManualSchema = z.object({
  sellerId: z.string().uuid(),
  utr: z
    .string()
    .trim()
    .min(4, "Enter the bank reference (UTR) of the transfer.")
    .max(64, "That reference is too long."),
  paidOn: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the date you made the transfer.")
    .optional()
    .or(z.literal("")),
  notes: z.string().trim().max(500).optional(),
});

/** Record a bank transfer an admin already made, for every ready hold. */
export async function recordManualPayout(
  _prev: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin("/admin/payouts");
  const parsed = recordManualSchema.safeParse({
    sellerId: form.get("sellerId"),
    utr: form.get("utr"),
    paidOn: form.get("paidOn") ?? "",
    notes: form.get("notes") ?? undefined,
  });
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const { sellerId, utr, paidOn, notes } = parsed.data;
  const paidAt = paidOn ? new Date(`${paidOn}T12:00:00Z`) : new Date();
  if (paidAt.getTime() > Date.now() + 86_400_000) {
    return { ok: false, message: "The transfer date can't be in the future." };
  }

  const result = await createSellerPayout({
    sellerId,
    method: "manual",
    actorId: admin.id,
    manual: { utr, paidAt, notes },
  });
  if (!result.ok) return { ok: false, message: result.message };
  revalidatePath(`/admin/sellers/${sellerId}`);
  return done(
    `Recorded ${formatCurrency(result.amountInrMinor, "INR", { fromMinor: true })} paid for ${result.holdCount} order${result.holdCount === 1 ? "" : "s"}. The seller has been notified.`,
  );
}

const sendSchema = z.object({
  sellerId: z.string().uuid(),
  method: z.enum(["razorpayx", "mock"]),
});

/** Send a seller's ready balance through RazorpayX (or the dev mock). */
export async function sendPayoutNow(
  _prev: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin("/admin/payouts");
  const parsed = sendSchema.safeParse({
    sellerId: form.get("sellerId"),
    method: form.get("method"),
  });
  if (!parsed.success) return { ok: false, message: "Pick a seller and a payout method." };
  const result = await createSellerPayout({
    sellerId: parsed.data.sellerId,
    method: parsed.data.method,
    actorId: admin.id,
  });
  if (!result.ok) return { ok: false, message: result.message };
  return done(
    `${formatCurrency(result.amountInrMinor, "INR", { fromMinor: true })} sent — it'll show as paid when the bank confirms.`,
  );
}

export async function retryPayoutAction(
  _prev: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin("/admin/payouts");
  const payoutId = z.string().uuid().safeParse(form.get("payoutId"));
  if (!payoutId.success) return { ok: false, message: "Missing payout." };
  const result = await retryPayout(payoutId.data);
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "payout.retry",
    targetType: "payout",
    targetId: payoutId.data,
    payload: { ok: result.ok, message: result.ok ? null : result.message },
  });
  if (!result.ok) return { ok: false, message: result.message };
  return done("Payout re-sent.");
}

const holdReasonSchema = z.object({
  holdId: z.string().uuid(),
  reason: z.string().trim().min(8, "Write a reason a colleague could act on.").max(500),
});

/** Freeze a hold (open dispute): release + payout skip it until unfrozen. */
export async function freezeHold(
  _prev: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin("/admin/payouts");
  const parsed = holdReasonSchema.safeParse({
    holdId: form.get("holdId"),
    reason: form.get("reason"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid." };
  const updated = await db
    .update(escrowHolds)
    .set({ frozenAt: new Date(), frozenReason: parsed.data.reason })
    .where(
      and(
        eq(escrowHolds.id, parsed.data.holdId),
        isNull(escrowHolds.payoutId),
        isNull(escrowHolds.frozenAt),
      ),
    )
    .returning({ id: escrowHolds.id });
  if (updated.length === 0) {
    return { ok: false, message: "That hold is already frozen or already paid out." };
  }
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "escrow.freeze",
    targetType: "escrow_hold",
    targetId: parsed.data.holdId,
    payload: { reason: parsed.data.reason },
  });
  return done("Frozen. It won't release or pay out until you unfreeze it.");
}

export async function unfreezeHold(
  _prev: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin("/admin/payouts");
  const holdId = z.string().uuid().safeParse(form.get("holdId"));
  if (!holdId.success) return { ok: false, message: "Missing hold." };
  await db
    .update(escrowHolds)
    .set({ frozenAt: null, frozenReason: null })
    .where(eq(escrowHolds.id, holdId.data));
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "escrow.unfreeze",
    targetType: "escrow_hold",
    targetId: holdId.data,
  });
  return done("Unfrozen.");
}

/**
 * Release a hold before its window ends — e.g. the buyer has confirmed they
 * received the piece and are happy. Requires a reason; audit-logged.
 */
export async function releaseHoldNow(
  _prev: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin("/admin/payouts");
  const parsed = holdReasonSchema.safeParse({
    holdId: form.get("holdId"),
    reason: form.get("reason"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid." };
  const now = new Date();
  const released = await db
    .update(escrowHolds)
    .set({ status: "released", releasedAt: now, releaseAt: now })
    .where(
      and(
        eq(escrowHolds.id, parsed.data.holdId),
        eq(escrowHolds.status, "held"),
        isNull(escrowHolds.frozenAt),
      ),
    )
    .returning({
      id: escrowHolds.id,
      orderId: escrowHolds.orderId,
      sellerId: escrowHolds.sellerId,
    });
  if (released.length === 0) {
    return { ok: false, message: "Only a held, unfrozen hold can be released early." };
  }
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "escrow.release_early",
    targetType: "escrow_hold",
    targetId: parsed.data.holdId,
    payload: { reason: parsed.data.reason },
  });
  await approveEarningsForReleasedHolds(released);
  return done("Released — it's now in the ready-to-pay list.");
}

/** Run the hourly escrow release right now. */
export async function runEscrowReleaseNow(
  _prev: AdminActionState,
  _form: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin("/admin/payouts");
  const released = await releaseEligibleHolds();
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "escrow.release_run",
    payload: { released: released.length },
  });
  return done(
    released.length === 0
      ? "Nothing was due for release."
      : `${released.length} hold${released.length === 1 ? "" : "s"} released to ready-to-pay.`,
  );
}

/** Run the automated payout pass right now. */
export async function runPayoutBatchNow(
  _prev: AdminActionState,
  _form: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin("/admin/payouts");
  const summary = await runPayoutBatch();
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "payout.batch_run",
    payload: summary,
  });
  if (summary.mode === "manual_only") {
    return done(
      `${summary.sellersAwaitingManualPayout} seller${summary.sellersAwaitingManualPayout === 1 ? "" : "s"} ready. Automated payouts need RazorpayX — record each transfer below once you've made it.`,
    );
  }
  return done(
    `${summary.payoutsCreated} payout${summary.payoutsCreated === 1 ? "" : "s"} sent (${formatCurrency(summary.totalInrPaiseScheduled, "INR", { fromMinor: true })}); ${summary.sellersSkippedBelowFloor} below the floor; ${summary.sellersFailed} failed.`,
  );
}
