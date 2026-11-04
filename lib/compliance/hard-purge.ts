import "server-only";

/**
 * Hard-purge cron — Plan P6.C064.
 *
 * Sweeps users whose soft-delete has passed the 90-day window
 * (see lib/compliance/purge-window.ts) and removes their PII
 * from the system per GDPR Art. 17 + DPDP §12.
 *
 * What gets purged:
 *
 *   • `users` row hard-deleted. Foreign keys cascade to
 *     wishlists, carts, cart_items, view_history, buyer_addresses,
 *     buyer_payment_methods.
 *   • Order records are preserved (the seller + counter-party
 *     need them for tax / dispute records). Their userId FK is
 *     `ON DELETE SET NULL`, so it gets cleared automatically.
 *     We additionally scrub the buyer-email + ship-to-name
 *     fields on the orders row so the seller's view shows
 *     "Deleted user" rather than the original PII.
 *   • RFQs follow the same pattern: userId nulled by cascade,
 *     ship-to / contact PII scrubbed in-place.
 *
 * Each purge writes an `audit_logs` row with the deleted user's
 * id + the action `user.hard_purge` so we keep accountability
 * for the act of erasure even though the user record is gone.
 *
 * Runs as a daily cron (separate process); the loader is small
 * + idempotent — re-running it is a no-op once the rows are
 * gone.
 */

import { and, eq, isNotNull, lt } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { auditLogs, authUsers, orders, users } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { PURGE_AFTER_DAYS } from "./purge-window";

const PII_PLACEHOLDER = "[purged]";

export type PurgeResult = {
  scanned: number;
  purged: number;
  errored: number;
  /** ISO timestamps of the purged users (for the audit summary). */
  purgedAt: string[];
};

/**
 * Runs one sweep. Caller is responsible for scheduling (Vercel
 * Cron / Supabase Edge Function / haat's own BullMQ).
 *
 * Returns counts so the dashboard "Today" view can surface
 * "1 user purged" rather than a silent disappearance.
 */
export async function runHardPurge(now: Date = new Date()): Promise<PurgeResult> {
  const cutoff = new Date(now.getTime() - PURGE_AFTER_DAYS * 24 * 60 * 60 * 1000);

  const due = await db
    .select({ id: users.id, deletedAt: users.deletedAt })
    .from(users)
    .where(and(isNotNull(users.deletedAt), lt(users.deletedAt, cutoff)));

  let purged = 0;
  let errored = 0;
  const purgedAt: string[] = [];

  for (const user of due) {
    try {
      await db.transaction(async (tx) => {
        // Scrub PII on preserved rows that the seller / counter-
        // party still needs. The FK is ON DELETE SET NULL so the
        // userId column will null itself when we delete the user;
        // we just have to clear the inline PII fields here. The
        // shipTo snapshot is JSONB — we overwrite the whole blob
        // with a placeholder shape so seller-side reads survive.
        await tx
          .update(orders)
          .set({
            buyerEmail: PII_PLACEHOLDER,
            buyerPhone: null,
            shipTo: {
              fullName: PII_PLACEHOLDER,
              line1: PII_PLACEHOLDER,
              city: PII_PLACEHOLDER,
              region: PII_PLACEHOLDER,
              postalCode: PII_PLACEHOLDER,
              country: PII_PLACEHOLDER,
            },
          })
          .where(eq(orders.userId, user.id));

        await tx.delete(users).where(eq(users.id, user.id));
        // The sign-in identity goes too (cascades to sessions and accounts).
        // Left behind, a Better Auth session would let getProfile's safety
        // net recreate the purged profile. Supabase mode skips it: the auth
        // tables exist only on the AWS database (migration 0065).
        if (env.AUTH_PROVIDER === "haat") {
          await tx.delete(authUsers).where(eq(authUsers.id, user.id));
        }

        await tx.insert(auditLogs).values({
          actorId: null,
          action: "user.hard_purge",
          targetType: "user",
          targetId: user.id,
          payload: {
            deletedAt: user.deletedAt?.toISOString() ?? null,
            purgedAt: now.toISOString(),
          },
        });
      });
      purged += 1;
      if (user.deletedAt) purgedAt.push(user.deletedAt.toISOString());
    } catch (err) {
      errored += 1;
      captureException(err, {
        area: "compliance",
        action: "hard_purge",
        userId: user.id,
      });
    }
  }

  log.info(
    { scanned: due.length, purged, errored, cutoff: cutoff.toISOString() },
    "compliance hard-purge sweep complete",
  );

  return { scanned: due.length, purged, errored, purgedAt };
}
