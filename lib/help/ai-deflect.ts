import "server-only";

/**
 * AI tier-1 deflection — Plan P5.C083.
 *
 * Given a user's question, take the help corpus (article titles
 * + summaries) and ask Claude Haiku to:
 *   • return the top 1-3 article slugs that answer the question
 *   • optionally write a 2-3 sentence direct answer when the
 *     corpus already contains it (so the user doesn't have to
 *     click through)
 *   • return empty if the question genuinely needs a human
 *
 * Goal per spec §13.3: deflect at least 30% of common questions
 * before they become tickets. Fail-safe: any Claude error → no
 * deflection, the contact form just opens a ticket.
 */

import { z } from "zod";
import { getLlmProvider } from "@/lib/ai";
import { captureException } from "@/lib/observability/capture";
import { HELP_ARTICLES, type HelpArticle } from "./articles";

const DEFLECT_SYSTEM = `You are haat's first-line help assistant.

Given the user's question and a list of help articles (slug + title + summary), decide:
1. Which 1-3 articles (if any) best answer the question. Return slugs in confidence order.
2. Whether you can answer directly from the article summaries in 2-3 sentences. If yes, write a short answer in plain prose; if not, leave \`answer\` empty.
3. A confidence value 0-1: how confident you are this is answerable from the corpus.

Rules:
- Only cite articles that are visibly relevant. If nothing fits, return empty suggested + 0 confidence.
- Never invent facts. If the corpus doesn't say it, you don't know it.
- Stay short. Buyers want fast triage, not essays.
- Don't promise refunds, timelines, or commitments. Stick to what the articles say.`;

const aiDeflectSchema = z.object({
  suggestedSlugs: z.array(z.string()).max(3),
  answer: z.string().max(600).optional(),
  confidence: z.number().min(0).max(1),
});

export type DeflectResult = {
  suggestedArticles: HelpArticle[];
  answer: string | null;
  confidence: number;
};

export async function deflectWithAi(question: string): Promise<DeflectResult> {
  const trimmed = question.trim();
  if (trimmed.length < 5) {
    return { suggestedArticles: [], answer: null, confidence: 0 };
  }

  const corpus = HELP_ARTICLES.map((a) => ({
    slug: a.slug,
    title: a.title,
    summary: a.summary,
  }));

  try {
    const llm = getLlmProvider();
    const { data } = await llm.completeJson({
      tier: "fast",
      traceName: "ai.help.deflect",
      system: DEFLECT_SYSTEM,
      user: [
        {
          type: "text",
          text: JSON.stringify({ question: trimmed, corpus }),
        },
      ],
      schema: aiDeflectSchema,
      maxTokens: 800,
    });

    const valid = new Set(HELP_ARTICLES.map((a) => a.slug));
    const slugs = data.suggestedSlugs.filter((s) => valid.has(s));
    const suggestedArticles = slugs
      .map((slug) => HELP_ARTICLES.find((a) => a.slug === slug))
      .filter((a): a is HelpArticle => Boolean(a));

    return {
      suggestedArticles,
      answer: data.answer && data.answer.trim().length > 0 ? data.answer.trim() : null,
      confidence: data.confidence,
    };
  } catch (err) {
    captureException(err, { area: "help", action: "ai-deflect" });
    return { suggestedArticles: [], answer: null, confidence: 0 };
  }
}
