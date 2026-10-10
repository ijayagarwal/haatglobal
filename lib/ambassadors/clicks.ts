import "server-only";

/**
 * Click counting for ambassador links. Counts only — no IP, no user id, no
 * cookie id — enough for an ambassador to see which links work, nothing that
 * profiles the people who tapped them. Best-effort: never throws.
 */

import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { ambassadorClicks, ambassadors, resaleLinks } from "@/lib/db/schema";
import { isValidAmbassadorCode } from "./rules";

export async function recordAmbassadorClick(input: {
  code: string;
  resaleLinkId?: string | null;
  landingPath?: string | null;
  country?: string | null;
}): Promise<void> {
  try {
    const code = input.code.toUpperCase();
    if (!isValidAmbassadorCode(code)) return;
    const [amb] = await db
      .select({ id: ambassadors.id })
      .from(ambassadors)
      .where(eq(ambassadors.code, code))
      .limit(1);
    if (!amb) return;
    await db.insert(ambassadorClicks).values({
      ambassadorId: amb.id,
      resaleLinkId: input.resaleLinkId ?? null,
      landingPath: input.landingPath?.split("?")[0]?.slice(0, 200) ?? null,
      country: input.country?.slice(0, 2).toUpperCase() ?? null,
    });
    if (input.resaleLinkId) {
      await db
        .update(resaleLinks)
        .set({ viewCount: sql`${resaleLinks.viewCount} + 1` })
        .where(eq(resaleLinks.id, input.resaleLinkId));
    }
  } catch {
    // Counting is a courtesy; a failure here must never affect the visitor.
  }
}
