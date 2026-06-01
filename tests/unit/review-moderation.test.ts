/**
 * Pure moderation-decision tests — Plan P5.C005.
 *
 * The AI call itself is integration-shaped (lives in moderation.ts
 * + needs Claude); what's unit-testable is the
 * `nextStatusFromModeration` rule that maps the model's label +
 * confidence to a status. Spec calls for "auto-approve clean,
 * queue suspect, reject spam" — pin every cell.
 */

import { describe, expect, it } from "vitest";
import {
  CONFIDENCE_AUTO_APPROVE,
  type ModerationResult,
  nextStatusFromModeration,
} from "@/lib/reviews/moderation-types";

const decide = (m: Partial<ModerationResult>): "published" | "rejected" | "flagged" =>
  nextStatusFromModeration({
    label: m.label ?? "clean",
    confidence: m.confidence ?? 0.9,
    notes: m.notes ?? null,
  });

describe("nextStatusFromModeration", () => {
  describe("clean", () => {
    it("at the threshold publishes", () => {
      expect(decide({ label: "clean", confidence: CONFIDENCE_AUTO_APPROVE })).toBe("published");
    });

    it("above the threshold publishes", () => {
      expect(decide({ label: "clean", confidence: 0.99 })).toBe("published");
    });

    it("below the threshold queues for human review", () => {
      expect(decide({ label: "clean", confidence: 0.5 })).toBe("flagged");
      expect(decide({ label: "clean", confidence: CONFIDENCE_AUTO_APPROVE - 0.01 })).toBe(
        "flagged",
      );
    });
  });

  describe("spam / profanity — always rejected", () => {
    it("spam at any confidence is rejected", () => {
      expect(decide({ label: "spam", confidence: 0.99 })).toBe("rejected");
      expect(decide({ label: "spam", confidence: 0.1 })).toBe("rejected");
    });

    it("profanity at any confidence is rejected", () => {
      expect(decide({ label: "profanity", confidence: 0.99 })).toBe("rejected");
      expect(decide({ label: "profanity", confidence: 0.1 })).toBe("rejected");
    });
  });

  describe("off_topic + needs_human", () => {
    it("off_topic always flags for human review (could be legit)", () => {
      expect(decide({ label: "off_topic", confidence: 0.99 })).toBe("flagged");
      expect(decide({ label: "off_topic", confidence: 0.1 })).toBe("flagged");
    });

    it("needs_human routes to admin queue", () => {
      expect(decide({ label: "needs_human", confidence: 0 })).toBe("flagged");
    });
  });

  describe("CONFIDENCE_AUTO_APPROVE contract", () => {
    it("is 0.85 — the haat 'we have to be sure' threshold", () => {
      expect(CONFIDENCE_AUTO_APPROVE).toBe(0.85);
    });

    it("is between 0.6 (model's own needs_human cutoff) and 1", () => {
      expect(CONFIDENCE_AUTO_APPROVE).toBeGreaterThan(0.6);
      expect(CONFIDENCE_AUTO_APPROVE).toBeLessThan(1);
    });
  });
});
