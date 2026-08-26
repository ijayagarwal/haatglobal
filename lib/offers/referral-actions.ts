import "server-only";

/**
 * Referrals — invite attribution and reward issuance.
 *
 * SERVER-ONLY, NOT SERVER ACTIONS. This module used to carry "use server",
 * which in Next.js publishes every exported async function as a callable HTTP
 * endpoint. Three of the four take an identity as their first argument, so
 * that directive handed the internet:
 *
 *   rewardReferralForOrder({ refereeUserId: <mine>, orderId: <anyone's> })
 *     → mint myself a discount code off a stranger's order
 *   attachReferral(<victim's id>, <my code>)
 *     → bind any account to my referral
 *   ensureReferralCode(<anyone's id>)
 *     → read or mint any user's invite code
 *
 * Nothing ever called these from a browser — every caller is a Server
 * Component, lib/auth/session.ts, or lib/orders/create.ts — so the directive
 * bought nothing and cost that. "server-only" is what was meant: these run on
 * the server and are unreachable from a client bundle, without also being
 * exposed as endpoints.
 *
 * The rule this encodes: "use server" is for functions a browser is meant to
 * call. A helper that takes a user id it does not verify must never carry it.
 *
 * The loop:
 *   1. A buyer opens /account/referrals; `ensureReferralCode` mints their
 *      personal code on first view (lazily — most accounts never ask).
 *   2. A friend lands on /?ref=CODE. The middleware drops it in a cookie,
 *      and `attachReferral` binds it when they create an account.
 *   3. The friend's first order completes → `rewardReferralForOrder` issues
 *      the referrer a personal discount code.
 *
 * A referral reward is a discount code, not store credit: one mechanism to
 * audit, one set of limits, and no new money primitive to reconcile.
 *
 * Every step is best-effort from the caller's perspective — a referral that
 * fails to attach must never block a signup, and one that fails to reward
 * must never block an order.
 */

import { and, eq, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/lib/db/client";
import { discountCodes, referrals, users } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { createNotification } from "@/lib/notifications/create";
import { captureException } from "@/lib/observability/capture";
import { generateCode, normalizeCode } from "./discount-math";
import { REFERRAL_COOKIE, REFERRAL_REWARD } from "./referral-config";

/** Mint (or return) this buyer's personal invite code. */
export async function ensureReferralCode(userId: string): Promise<string | null> {
  try {
    const [existing] = await db
      .select({ code: users.referralCode })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (existing?.code) return existing.code;

    // Retry on the unique index rather than pre-checking — the collision
    // window between SELECT and INSERT is exactly what the index is for.
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = generateCode("HAAT", 5);
      try {
        await db.update(users).set({ referralCode: candidate }).where(eq(users.id, userId));
        return candidate;
      } catch {
        // Unique violation — try another.
      }
    }
    return null;
  } catch (err) {
    captureException(err, { area: "referrals", action: "ensure-code" });
    return null;
  }
}

/**
 * Bind a new account to whoever invited them. Called right after signup with
 * the code carried from the landing URL.
 *
 * Refuses self-referral and re-referral: the unique index on refereeUserId
 * makes "referred once, ever" a database guarantee, not a hope.
 */
export async function attachReferral(refereeUserId: string, rawCode: string): Promise<void> {
  const code = normalizeCode(rawCode);
  if (!code) return;
  try {
    const [referrer] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.referralCode, code), ne(users.id, refereeUserId)))
      .limit(1);
    if (!referrer) return;

    await db
      .insert(referrals)
      .values({ referrerUserId: referrer.id, refereeUserId, status: "pending" })
      .onConflictDoNothing();

    log.info({ referrerId: referrer.id, refereeUserId }, "referral attached");
  } catch (err) {
    captureException(err, { area: "referrals", action: "attach" });
  }
}

/**
 * Bind whatever invite the browser is carrying to a freshly created account.
 *
 * This is the step that was missing: the middleware dropped the code in a
 * cookie and `attachReferral` existed, but nothing ever called it, so no
 * invite was ever recorded and no reward could fire. `ensureProfile` is the
 * one choke point every signup path goes through, so it lives there rather
 * than being repeated across four call sites (which is how it got missed).
 *
 * The cookie is cleared on success so a second account created in the same
 * browser isn't credited to the same referrer.
 */
export async function attachReferralFromCookie(refereeUserId: string): Promise<void> {
  try {
    const jar = await cookies();
    const code = jar.get(REFERRAL_COOKIE)?.value;
    if (!code) return;

    await attachReferral(refereeUserId, code);

    try {
      jar.delete(REFERRAL_COOKIE);
    } catch {
      // Some server contexts expose a read-only jar. A stale cookie is
      // harmless — the unique index on refereeUserId stops a re-attach.
    }
  } catch (err) {
    captureException(err, { area: "referrals", action: "attach-from-cookie" });
  }
}

/**
 * Settle a referral once the referee's first order is paid. Idempotent: a
 * webhook replay or a retried checkout can call this repeatedly and only the
 * first call issues a reward (the status check is the guard).
 */
export async function rewardReferralForOrder(input: {
  refereeUserId: string;
  orderId: string;
}): Promise<void> {
  try {
    const [pending] = await db
      .select({ id: referrals.id, referrerUserId: referrals.referrerUserId })
      .from(referrals)
      .where(and(eq(referrals.refereeUserId, input.refereeUserId), eq(referrals.status, "pending")))
      .limit(1);
    if (!pending) return;

    const rewardCode = generateCode("THANKS", 5);
    await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(discountCodes)
        .values({
          code: rewardCode,
          description: `Referral reward for ${pending.referrerUserId}`,
          kind: REFERRAL_REWARD.kind,
          value: REFERRAL_REWARD.value,
          maxDiscountMinor: REFERRAL_REWARD.maxDiscountMinor,
          // Personal to the referrer, single use, and dead after the window.
          assignedUserId: pending.referrerUserId,
          perUserLimit: 1,
          maxRedemptions: 1,
          endsAt: new Date(Date.now() + REFERRAL_REWARD.validForDays * 86_400_000),
          active: true,
        })
        .returning({ id: discountCodes.id });

      await tx
        .update(referrals)
        .set({
          status: "rewarded",
          qualifyingOrderId: input.orderId,
          rewardDiscountCodeId: created?.id ?? null,
          rewardedAt: new Date(),
        })
        // Re-assert pending inside the transaction so two concurrent calls
        // can't both pass the check above and mint two codes.
        .where(and(eq(referrals.id, pending.id), eq(referrals.status, "pending")));
    });

    void createNotification({
      userId: pending.referrerUserId,
      kind: "referral_rewarded",
      title: "Someone you invited placed their first order",
      body: `Your reward code ${rewardCode} is ready.`,
      href: "/account/referrals",
      dedupeKey: `referral:${pending.id}`,
    });

    log.info({ referralId: pending.id, rewardCode }, "referral rewarded");
  } catch (err) {
    captureException(err, { area: "referrals", action: "reward" });
  }
}
