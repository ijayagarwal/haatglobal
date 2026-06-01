/**
 * Pure types for review AI moderation — Plan P5.C003.
 *
 * Lives in its own module so the moderator's Zod schema + the action
 * + the admin queue can all import without dragging server-only deps.
 */

import { z } from "zod";

export const MODERATION_LABELS = [
  "clean",
  "spam",
  "profanity",
  "off_topic",
  "needs_human",
] as const;

export type ModerationLabel = (typeof MODERATION_LABELS)[number];

export const moderationSchema = z.object({
  label: z.enum(MODERATION_LABELS),
  /** Confidence on the label, 0-1. Below CONFIDENCE_AUTO_APPROVE we
   *  defer to a human regardless of label (the buyer's review still
   *  reaches them — just not the product page until checked). */
  confidence: z.number().min(0).max(1),
  /** Short rationale, shown only to the admin queue. PII-safe. */
  notes: z.string().max(280).nullable().optional(),
});

export type ModerationResult = z.infer<typeof moderationSchema>;

/** Above this, a `clean` label auto-publishes; below this, even
 *  clean reviews queue for human review. Spec calls for "auto-
 *  approve clean" (P5.C003) — we set the bar at 0.85 confidence so
 *  the model has to be sure. */
export const CONFIDENCE_AUTO_APPROVE = 0.85;

/**
 * Decide the next review status from the moderation result.
 * Pure — testable without DB or AI.
 *
 *   clean + high-confidence    → published
 *   spam / profanity (any conf) → rejected
 *   needs_human / low-confidence → flagged (admin queue)
 *   off_topic                  → flagged (admin queue; could be a
 *                                  legitimate review with a quirky
 *                                  framing, so human eyes confirm)
 */
export function nextStatusFromModeration(
  result: ModerationResult,
): "published" | "rejected" | "flagged" {
  if (result.label === "spam" || result.label === "profanity") return "rejected";
  if (result.label === "clean" && result.confidence >= CONFIDENCE_AUTO_APPROVE) {
    return "published";
  }
  return "flagged";
}
