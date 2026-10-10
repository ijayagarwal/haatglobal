"use server";

/**
 * Server action wrapper around deflectWithAi — Plan P5.C083.
 *
 * The contact form's client component invokes this before
 * submission. The action is intentionally read-only (no DB
 * writes) so spamming it doesn't pollute tables — but every call is
 * an AI request anyone can make signed out, so the question is capped
 * and each IP gets a small budget (a spent budget just means no
 * suggestions; the contact form still submits).
 *
 * Returns a shape the client can render directly: titles +
 * slugs + the optional AI answer + confidence.
 */

import { headers } from "next/headers";
import { resolveClientIp } from "@/lib/security/client-ip";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { deflectWithAi } from "./ai-deflect";

const MAX_QUESTION_CHARS = 1000;

export type DeflectActionResult = {
  ok: boolean;
  question: string;
  suggestions: Array<{ slug: string; title: string; summary: string }>;
  answer: string | null;
  confidence: number;
};

export async function deflectQuestion(question: string): Promise<DeflectActionResult> {
  const trimmed = typeof question === "string" ? question.trim().slice(0, MAX_QUESTION_CHARS) : "";
  const none: DeflectActionResult = {
    ok: false,
    question: trimmed,
    suggestions: [],
    answer: null,
    confidence: 0,
  };
  if (trimmed.length < 5) return none;
  const verdict = checkRateLimit({
    namespace: "help-deflect",
    key: resolveClientIp(await headers()),
    limit: 12,
    windowSeconds: 600,
  });
  if (!verdict.ok) return none;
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
