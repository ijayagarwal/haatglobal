"use server";

/**
 * Server action wrapper around deflectWithAi — Plan P5.C083.
 *
 * The contact form's client component invokes this before
 * submission. The action is intentionally read-only (no DB
 * writes) so spamming it doesn't pollute tables.
 *
 * Returns a shape the client can render directly: titles +
 * slugs + the optional AI answer + confidence.
 */

import { deflectWithAi } from "./ai-deflect";

export type DeflectActionResult = {
  ok: boolean;
  question: string;
  suggestions: Array<{ slug: string; title: string; summary: string }>;
  answer: string | null;
  confidence: number;
};

export async function deflectQuestion(question: string): Promise<DeflectActionResult> {
  const trimmed = question.trim();
  if (trimmed.length < 5) {
    return {
      ok: false,
      question: trimmed,
      suggestions: [],
      answer: null,
      confidence: 0,
    };
  }
  const result = await deflectWithAi(trimmed);
  return {
    ok: true,
    question: trimmed,
    suggestions: result.suggestedArticles.map((a) => ({
      slug: a.slug,
      title: a.title,
      summary: a.summary,
    })),
    answer: result.answer,
    confidence: result.confidence,
  };
}
