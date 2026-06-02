import "server-only";

/**
 * recordProductView — upsert helper called from /products/[slug].
 *
 * Idempotent on (userId, productId) — visiting the same product
 * twice updates lastViewedAt rather than appending a row. Guest
 * sessions are no-ops; we don't track unauthenticated users for
 * the buyer home until they sign in.
 *
 * Fire-and-forget at the call site — failures are logged but never
 * surface to the page. The buyer doesn't lose anything if a single
 * recording misses.
 */

import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { viewHistory } from "@/lib/db/schema";
import { captureException } from "@/lib/observability/capture";

export async function recordProductView(
  userId: string | null | undefined,
  productId: string,
): Promise<void> {
  if (!userId) return;
  try {
    await db
      .insert(viewHistory)
      .values({ userId, productId, lastViewedAt: new Date() })
      .onConflictDoUpdate({
        target: [viewHistory.userId, viewHistory.productId],
        set: { lastViewedAt: sql`NOW()` },
      });
  } catch (err) {
    captureException(err, { area: "view-history", action: "record", userId, productId });
  }
}
