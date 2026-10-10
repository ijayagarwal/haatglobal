/**
 * Seller payouts — create, record and batch. Server-only (DB + provider).
 *
 * WHY THIS WAS REWRITTEN
 * ----------------------
 * The original daily batch could never pay anyone: it skipped every seller
 * without a RazorpayX fund account, and nothing ever created one. It also
 * paid the hold's whole buyer-currency amount re-converted at payout-day FX
 * — goods, shipping, duty, tax, with no commission — so even if it had run,
 * the amounts would have been wrong. And there was no way for an admin to
 * record the bank transfers they were actually making by hand.
 *
 * NOW
 * ---
 * `createSellerPayout` is the one way money leaves for a seller:
 *
 *   method "manual"    — an admin transferred the money (NEFT/IMPS/UPI) and
 *                        records it here with the bank reference (UTR). The
 *                        payout is `paid` immediately.
 *   method "razorpayx" — the payout is sent through RazorpayX. The seller's
 *                        fund account is created on demand from their
 *                        verified bank details; the RazorpayX webhook flips
 *                        it to `paid` with the UTR.
 *   method "mock"      — dev only; simulates the RazorpayX path.
 *
 * Amounts come from the payout ledger (lib/payouts/ledger.ts): exactly the
 * INR each hold owes the seller, fixed at order time. Consumed holds are
 * tagged inside the same transaction that creates the payout, guarded so a
 * double-click, a concurrent admin, or the daily run can never pay one hold
 * twice.
 *
 * `runPayoutBatch` (daily cron) pays every seller with a ready balance above
 * the floor — automatically through RazorpayX when it's configured; on a
 * deployment without RazorpayX it leaves balances for an admin to pay from
 * the console (it never "pays" through the mock in production).
 */

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { auditLogs, escrowHolds, payouts, sellers } from "@/lib/db/schema";
import type { PayoutSourceBreakdown } from "@/lib/db/schema/payouts";
import { env } from "@/lib/env";
import { formatCurrency } from "@/lib/i18n/format";
import { getPayoutProvider } from "@/lib/integrations/payouts";
import { log } from "@/lib/log";
import { createNotification } from "@/lib/notifications/create";
import { captureException } from "@/lib/observability/capture";
import { getSettings } from "@/lib/settings";
import { ensureSellerFundAccount } from "./fund-account";
import { type LedgerHold, loadLedgerHolds } from "./ledger";

export type PayoutMethod = "manual" | "razorpayx" | "mock";

export type CreatePayoutResult =
  | { ok: true; payoutId: string; amountInrMinor: number; holdCount: number; status: string }
  | {
      ok: false;
      reason:
        | "nothing_ready"
        | "below_floor"
        | "no_fund_account"
        | "provider_rejected"
        | "provider_error"
        | "race"
        | "invalid";
      message: string;
    };

/** Methods this deployment can actually pay through. */
export function availablePayoutMethods(): PayoutMethod[] {
  if (env.PAYOUT_PROVIDER === "razorpayx") return ["razorpayx", "manual"];
  // The mock rail is a dev convenience — never offered where money is real.
  return env.NODE_ENV === "production" ? ["manual"] : ["manual", "mock"];
}

function breakdownFor(holds: LedgerHold[]): PayoutSourceBreakdown {
  const byCurrency = new Map<string, { amountMinor: number; inrMinor: number }>();
  for (const h of holds) {
    const cur = byCurrency.get(h.currency) ?? { amountMinor: 0, inrMinor: 0 };
    cur.amountMinor += h.amountMinor;
    cur.inrMinor += h.payout.payoutInrMinor;
    byCurrency.set(h.currency, cur);
  }
  return Array.from(byCurrency.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, v]) => ({
      currency,
      amountMinor: v.amountMinor,
      // Effective INR per buyer-currency minor unit for this payout — the
      // FIRC reads it. Under the seller-price model the INR is fixed at
      // order time, so this is descriptive, not a conversion input.
      inrPerUnit: v.amountMinor > 0 ? v.inrMinor / v.amountMinor : 0,
      inrMinor: v.inrMinor,
    }));
}

export async function createSellerPayout(input: {
  sellerId: string;
  method: PayoutMethod;
  /** Admin making the payout; null for the scheduled run. */
  actorId?: string | null;
  /** Pay only these holds (must be ready and the seller's). Default: all ready. */
  holdIds?: string[];
  /** Required for method "manual": the bank reference of the transfer made. */
  manual?: { utr: string; paidAt?: Date; notes?: string };
  /** Enforce the minimum-payout floor (the scheduled run does; admins don't). */
  enforceFloor?: boolean;
}): Promise<CreatePayoutResult> {
  if (!availablePayoutMethods().includes(input.method)) {
    return { ok: false, reason: "invalid", message: `${input.method} isn't available here.` };
  }
  if (input.method === "manual" && !input.manual?.utr?.trim()) {
    return {
      ok: false,
      reason: "invalid",
      message: "Enter the bank reference (UTR) of the transfer you made.",
    };
  }

  const ready = (
    await loadLedgerHolds({
      sellerId: input.sellerId,
      holdIds: input.holdIds,
      unpaidOnly: true,
    })
  ).filter((h) => h.stage === "ready");
  if (ready.length === 0) {
    return { ok: false, reason: "nothing_ready", message: "Nothing is ready to pay this seller." };
  }

  const amountInrMinor = ready.reduce((s, h) => s + h.payout.payoutInrMinor, 0);
  if (amountInrMinor <= 0) {
    return { ok: false, reason: "nothing_ready", message: "Ready balance is zero." };
  }
  if (input.enforceFloor) {
    const { minPayoutInrMinor } = await getSettings("payouts");
    if (amountInrMinor < minPayoutInrMinor) {
      return {
        ok: false,
        reason: "below_floor",
        message: `Below the ${formatCurrency(minPayoutInrMinor, "INR", { fromMinor: true })} payout floor.`,
      };
    }
  }

  // RazorpayX needs a fund account before anything is written, so a seller
  // with unusable bank details doesn't end up with holds locked to a payout
  // that can never be sent.
  let fundAccountId: string | null = null;
  if (input.method === "razorpayx" || input.method === "mock") {
    const fa = await ensureSellerFundAccount(input.sellerId);
    if (!fa.ok) {
      return { ok: false, reason: "no_fund_account", message: fa.message };
    }
    fundAccountId = fa.fundAccountId;
  }

  const holdIds = ready.map((h) => h.id);
  const now = new Date();
  let payoutId: string;
  try {
    payoutId = await db.transaction(async (tx) => {
      const isManual = input.method === "manual";
      const [created] = await tx
        .insert(payouts)
        .values({
          sellerId: input.sellerId,
          amountInrMinor,
          sourceBreakdown: breakdownFor(ready),
          holdIds,
          status: isManual ? "paid" : "scheduled",
          paymentProvider: input.method,
          utr: isManual ? (input.manual?.utr.trim() ?? null) : null,
          settledAt: isManual ? (input.manual?.paidAt ?? now) : null,
          submittedAt: isManual ? (input.manual?.paidAt ?? now) : null,
          notes: input.manual?.notes?.trim() || null,
          createdByUserId: input.actorId ?? null,
        })
        .returning({ id: payouts.id });
      if (!created) throw new Error("payouts insert returned no row");

      // Tag exactly the holds we priced — and only if they're still ready.
      // A concurrent payout that got there first makes this match fewer rows
      // and the whole transaction rolls back.
      const tagged = await tx
        .update(escrowHolds)
        .set({ payoutId: created.id })
        .where(
          and(
            inArray(escrowHolds.id, holdIds),
            eq(escrowHolds.sellerId, input.sellerId),
            eq(escrowHolds.status, "released"),
            isNull(escrowHolds.payoutId),
            isNull(escrowHolds.frozenAt),
          ),
        )
        .returning({ id: escrowHolds.id });
      if (tagged.length !== holdIds.length) {
        throw new PayoutRaceError();
      }

      if (input.actorId) {
        await tx.insert(auditLogs).values({
          actorId: input.actorId,
          action: isManual ? "payout.recorded_manual" : "payout.created",
          targetType: "seller",
          targetId: input.sellerId,
          payload: {
            payoutId: created.id,
            method: input.method,
            amountInrMinor,
            holdCount: holdIds.length,
            utr: input.manual?.utr ?? null,
          },
        });
      }
      return created.id;
    });
  } catch (err) {
    if (err instanceof PayoutRaceError) {
      return {
        ok: false,
        reason: "race",
        message: "Some of these orders were just paid by someone else. Refresh and try again.",
      };
    }
    captureException(err, { tags: { area: "payouts", phase: "create" }, extra: input });
    return { ok: false, reason: "provider_error", message: "Couldn't record the payout." };
  }

  if (input.method === "manual") {
    void notifySellerPaid(input.sellerId, payoutId, amountInrMinor, input.manual?.utr ?? null);
    return { ok: true, payoutId, amountInrMinor, holdCount: holdIds.length, status: "paid" };
  }

  // Send through the provider. On rejection the payout is marked failed and
  // its holds are released back to "ready" so it can be retried or paid by
  // hand — never stranded on a payout that will not happen.
  try {
    const result = await getPayoutProvider().createPayout({
      fundAccountId: fundAccountId as string,
      amountInrPaise: amountInrMinor,
      idempotencyKey: payoutId,
      narration: `haat earnings ${now.toISOString().slice(0, 10)}`,
    });
    if (!result.ok) {
      await failPayoutAndFreeHolds(payoutId, result.message);
      return { ok: false, reason: "provider_rejected", message: result.message };
    }
    await db
      .update(payouts)
      .set({ providerPayoutId: result.providerPayoutId, status: "processing", submittedAt: now })
      .where(eq(payouts.id, payoutId));
    return { ok: true, payoutId, amountInrMinor, holdCount: holdIds.length, status: "processing" };
  } catch (err) {
    // Network failure mid-call: the provider MAY have accepted it (the
    // idempotency key makes a retry safe), so the holds stay attached and
    // the payout stays `scheduled` for an admin to retry.
    captureException(err, {
      tags: { area: "payouts", phase: "provider-create" },
      extra: { payoutId },
    });
    return {
      ok: false,
      reason: "provider_error",
      message:
        "The payout provider didn't answer. It's saved as scheduled — retry it from Payouts.",
    };
  }
}

class PayoutRaceError extends Error {
  constructor() {
    super("payout race");
    this.name = "PayoutRaceError";
  }
}

/** Mark a payout failed and put its holds back in the ready pool. */
export async function failPayoutAndFreeHolds(payoutId: string, reason: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(payouts)
      .set({ status: "failed", failureReason: reason.slice(0, 500), failedAt: new Date() })
      .where(eq(payouts.id, payoutId));
    await tx.update(escrowHolds).set({ payoutId: null }).where(eq(escrowHolds.payoutId, payoutId));
  });
}

/** Retry a payout stuck in `scheduled` / `failed` through the provider. */
export async function retryPayout(payoutId: string): Promise<CreatePayoutResult> {
  const [p] = await db.select().from(payouts).where(eq(payouts.id, payoutId)).limit(1);
  if (!p) return { ok: false, reason: "invalid", message: "Payout not found." };
  if (p.status !== "scheduled") {
    return { ok: false, reason: "invalid", message: `A ${p.status} payout can't be retried.` };
  }
  const fa = await ensureSellerFundAccount(p.sellerId);
  if (!fa.ok) return { ok: false, reason: "no_fund_account", message: fa.message };
  const result = await getPayoutProvider().createPayout({
    fundAccountId: fa.fundAccountId,
    amountInrPaise: p.amountInrMinor,
    idempotencyKey: p.id,
    narration: `haat earnings ${new Date().toISOString().slice(0, 10)}`,
  });
  if (!result.ok) {
    await failPayoutAndFreeHolds(p.id, result.message);
    return { ok: false, reason: "provider_rejected", message: result.message };
  }
  await db
    .update(payouts)
    .set({
      providerPayoutId: result.providerPayoutId,
      status: "processing",
      submittedAt: new Date(),
    })
    .where(eq(payouts.id, p.id));
  return {
    ok: true,
    payoutId: p.id,
    amountInrMinor: p.amountInrMinor,
    holdCount: p.holdIds.length,
    status: "processing",
  };
}

/** Bell + body copy when money has actually left for the seller's bank. */
export async function notifySellerPaid(
  sellerId: string,
  payoutId: string,
  amountInrMinor: number,
  utr: string | null,
): Promise<void> {
  try {
    const [s] = await db
      .select({ userId: sellers.userId })
      .from(sellers)
      .where(eq(sellers.id, sellerId))
      .limit(1);
    if (!s) return;
    await createNotification({
      userId: s.userId,
      kind: "payout_sent",
      title: `${formatCurrency(amountInrMinor, "INR", { fromMinor: true })} sent to your bank`,
      body: utr
        ? `Bank reference (UTR) ${utr}`
        : "It should reach your account within a working day.",
      href: "/seller/payouts",
      dedupeKey: `payout:${payoutId}`,
    });
  } catch (err) {
    captureException(err, { tags: { area: "payouts", phase: "notify" }, extra: { payoutId } });
  }
}

export type BatchSummary = {
  mode: "razorpayx" | "mock" | "manual_only";
  payoutsCreated: number;
  sellersSkippedBelowFloor: number;
  sellersFailed: number;
  sellersAwaitingManualPayout: number;
  totalInrPaiseScheduled: number;
};

/**
 * Daily run. Pays every seller with a ready balance above the floor through
 * the automated rail, when there is one. Without RazorpayX (production on the
 * mock), it only counts who is waiting — admins pay them from the console.
 */
export async function runPayoutBatch(): Promise<BatchSummary> {
  const methods = availablePayoutMethods();
  const auto: PayoutMethod | null = methods.includes("razorpayx")
    ? "razorpayx"
    : methods.includes("mock")
      ? "mock"
      : null;

  const readySellers = await db
    .selectDistinct({ sellerId: escrowHolds.sellerId })
    .from(escrowHolds)
    .where(
      and(
        eq(escrowHolds.status, "released"),
        isNull(escrowHolds.payoutId),
        isNull(escrowHolds.frozenAt),
        sql`${escrowHolds.sellerId} IS NOT NULL`,
      ),
    );

  const summary: BatchSummary = {
    mode: auto ?? "manual_only",
    payoutsCreated: 0,
    sellersSkippedBelowFloor: 0,
    sellersFailed: 0,
    sellersAwaitingManualPayout: 0,
    totalInrPaiseScheduled: 0,
  };

  for (const { sellerId } of readySellers) {
    if (!sellerId) continue;
    if (!auto) {
      summary.sellersAwaitingManualPayout++;
      continue;
    }
    const result = await createSellerPayout({ sellerId, method: auto, enforceFloor: true });
    if (result.ok) {
      summary.payoutsCreated++;
      summary.totalInrPaiseScheduled += result.amountInrMinor;
    } else if (result.reason === "below_floor") {
      summary.sellersSkippedBelowFloor++;
    } else {
      summary.sellersFailed++;
      log.warn(
        { sellerId, reason: result.reason, message: result.message },
        "payout batch: seller failed",
      );
    }
  }

  log.info(summary, "payout batch complete");
  return summary;
}
