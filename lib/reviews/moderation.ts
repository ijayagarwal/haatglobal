import "server-only";

/**
 * AI review moderation — Plan P5.C003.
 *
 * Calls Claude Haiku 4.5 (fast tier — classification is cheap) to
 * classify a review into one of:
 *   • clean       — looks like an honest review
 *   • spam        — promotional / repeat / off-platform link
 *   • profanity   — slur / hateful / abusive language
 *   • off_topic   — not actually about the product (random rant)
 *   • needs_human — model isn't sure
 *
 * Cost projection (P4.C093 math): Haiku at $1/M input → 500-token
 * average input × 4k reviews/month = ~$2/month at the spec's review
 * velocity. Comfortable within budget.
 *
 * Failure mode: the model errors / times out → we default to
 * `needs_human` rather than auto-publish. Spec's "auto-approve
 * clean" only fires on positive evidence of clean + high
 * confidence; uncertainty defaults to safe-for-buyers.
 */

import { getLlmProvider } from "@/lib/ai";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { type ModerationResult, moderationSchema } from "./moderation-types";

const SYSTEM = `You are a review-moderation assistant for haat, a premium global marketplace of India-made goods.

Classify the buyer's review into exactly one label:
- "clean"       — a genuine review (positive, mixed, or critical, but on-topic and respectful)
- "spam"        — promotional content, external links, repeated text, gaming the rating
- "profanity"   — slurs, hate speech, harassment, sexual content, threats
- "off_topic"   — not actually about the product/seller (random rant about politics, weather, unrelated complaints)
- "needs_human" — your confidence is below 0.6 or the content is borderline

Return your confidence in the label as a number from 0 to 1. Use 0.95+ only when you're certain.

Be generous toward critical reviews — a 1-star review with a thoughtful complaint is "clean", not "spam". haat earns buyer trust by surfacing honest critique.

Brief reasoning in "notes" (≤280 chars, PII-safe).`;

export type ReviewModerationInput = {
  rating: number;
  title?: string | null;
  body?: string | null;
};

export async function moderateReview(input: ReviewModerationInput): Promise<ModerationResult> {
  const llm = getLlmProvider();
  try {
    const { data } = await llm.completeJson({
      tier: "fast",
      traceName: "ai.review.moderate",
      system: SYSTEM,
      user: [
        {
          type: "text",
          text: [
            `Rating: ${input.rating} of 5`,
            input.title ? `Title: ${input.title}` : null,
            input.body ? `Review:\n${input.body}` : null,
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      ],
      schema: moderationSchema,
      maxTokens: 400,
    });
    log.info({ label: data.label, confidence: data.confidence }, "review moderation");
    return data;
  } catch (err) {
    captureException(err, { tags: { area: "reviews", action: "moderate" } });
    // Safe fail-shut default.
    return {
      label: "needs_human",
      confidence: 0,
      notes: "Moderation call failed; routed to human review.",
    };
  }
}

// Re-export the pure helpers + schema so callers have one import.
export {
  CONFIDENCE_AUTO_APPROVE,
  MODERATION_LABELS,
  type ModerationLabel,
  type ModerationResult,
  moderationSchema,
  nextStatusFromModeration,
} from "./moderation-types";
