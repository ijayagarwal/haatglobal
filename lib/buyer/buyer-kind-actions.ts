"use server";

/**
 * setBuyerKind — records a signed-in buyer's individual/business choice from
 * the one-time prompt (most users arrive via login/OAuth and never see the
 * signup form, so we ask them once in-app). Stamps buyerKindChosenAt so the
 * prompt doesn't return.
 */

import { eq } from "drizzle-orm";
import { z } from "zod";
import { getProfile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";

const kindSchema = z.enum(["individual", "business"]);

export async function setBuyerKind(kind: unknown): Promise<{ ok: boolean }> {
  const parsed = kindSchema.safeParse(kind);
  if (!parsed.success) return { ok: false };
  const profile = await getProfile();
  if (!profile) return { ok: false };

  await db
    .update(users)
    .set({ buyerKind: parsed.data, buyerKindChosenAt: new Date() })
    .where(eq(users.id, profile.id));
  return { ok: true };
}
