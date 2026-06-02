"use server";

/**
 * clearViewHistory — Plan P5.C064.
 *
 * Wipes the requesting user's view_history rows. Exposed on
 * /account/settings so the buyer can clear the trail any time.
 *
 * Idempotent — re-running on an empty history is a no-op.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { viewHistory } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

export type ClearViewHistoryState = {
  ok: boolean;
  message?: string;
};

export async function clearViewHistory(
  _prev: ClearViewHistoryState | undefined,
  _form: FormData,
): Promise<ClearViewHistoryState> {
  const profile = await requireUser("/account/settings");
  try {
    const deleted = await db
      .delete(viewHistory)
      .where(eq(viewHistory.userId, profile.id))
      .returning({ id: viewHistory.id });
    log.info({ userId: profile.id, deleted: deleted.length }, "view history cleared by buyer");
  } catch (err) {
    captureException(err, { area: "view-history", action: "clear", userId: profile.id });
    return { ok: false, message: "Couldn't clear your history — please try again." };
  }

  revalidatePath("/account/settings");
  revalidatePath("/");
  return { ok: true, message: "Cleared. The 'Continue browsing' strip is empty now." };
}
