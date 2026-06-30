"use server";

/**
 * Category demand actions — buyers upvote a not-yet-live category (with an
 * optional note) or suggest something not in the taxonomy at all.
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isLiveCategory } from "@/lib/categories/live";
import { db } from "@/lib/db/client";
import { categories, categoryRequests } from "@/lib/db/schema";
import { ensureVoterKey } from "./voter";

export type VoteResult = { ok: true } | { ok: false; message: string };

const noteSchema = z
  .string()
  .trim()
  .max(500, "Keep it under 500 characters.")
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null));

export async function upvoteCategory(slug: string, noteInput?: unknown): Promise<VoteResult> {
  const cleanSlug = String(slug ?? "").trim();
  if (!cleanSlug) return { ok: false, message: "Pick a category." };
  if (isLiveCategory(cleanSlug)) return { ok: false, message: "That category is already live." };

  // Must be a real, active category in the taxonomy.
  const [cat] = await db
    .select({ slug: categories.slug })
    .from(categories)
    .where(and(eq(categories.slug, cleanSlug), eq(categories.active, true)))
    .limit(1);
  if (!cat) return { ok: false, message: "Unknown category." };

  const note = noteSchema.safeParse(noteInput);
  const noteValue = note.success ? note.data : null;
  const voterKey = await ensureVoterKey();

  // One upvote per (voter, category); a repeat just refreshes the note.
  await db
    .insert(categoryRequests)
    .values({ voterKey, categorySlug: cleanSlug, note: noteValue })
    .onConflictDoUpdate({
      target: [categoryRequests.voterKey, categoryRequests.categorySlug],
      set: { note: noteValue, updatedAt: new Date() },
    });

  revalidatePath("/requests");
  revalidatePath("/c");
  return { ok: true };
}

export async function suggestCategory(textInput: unknown): Promise<VoteResult> {
  const parsed = z
    .string()
    .trim()
    .min(2, "Tell us what you're looking for.")
    .max(500, "Keep it under 500 characters.")
    .safeParse(textInput);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid suggestion." };
  }

  const voterKey = await ensureVoterKey();
  // Free-text suggestion → categorySlug null (a voter may leave several).
  await db.insert(categoryRequests).values({ voterKey, categorySlug: null, note: parsed.data });

  revalidatePath("/requests");
  revalidatePath("/c");
  return { ok: true };
}
