"use server";

/**
 * AI summary of category demand — turns the raw votes + free-text suggestions
 * into a concise "here's what buyers want next" for the admin. On-demand
 * (admin clicks a button), via the fast LLM tier through the provider
 * abstraction. Admin-guarded.
 */

import { z } from "zod";
import { getLlmProvider } from "@/lib/ai";
import { requireAdmin } from "@/lib/auth/session";
import { loadCategoryRequestSummary } from "./queries";

const summarySchema = z.object({
  summary: z.string(),
  topRequests: z.array(z.string()).max(10),
});

export type DemandSummaryResult =
  | { ok: true; summary: string; topRequests: string[] }
  | { ok: false; message: string };

export async function summarizeCategoryDemand(): Promise<DemandSummaryResult> {
  await requireAdmin("/admin/category-requests");

  const data = await loadCategoryRequestSummary();
  if (data.totalVotes + data.totalSuggestions === 0) {
    return { ok: false, message: "No demand collected yet — nothing to summarise." };
  }

  const tallies = data.tallies.map((t) => `${t.nameEn}: ${t.votes} vote(s)`).join("\n") || "(none)";
  const suggestions =
    data.suggestions
      .slice(0, 200)
      .map((s) => `- ${s.note}`)
      .join("\n") || "(none)";

  try {
    const llm = getLlmProvider();
    const { data: out } = await llm.completeJson({
      tier: "fast",
      system:
        "You analyse customer demand for haat, a marketplace for India-made goods. Be concise, concrete, and commercial. Identify what buyers most want haat to stock next, grouping similar free-text requests.",
      user: [
        {
          type: "text",
          text: `Category upvotes:\n${tallies}\n\nFree-text suggestions:\n${suggestions}\n\nWrite a 2–4 sentence summary of what customers most want, then list the top specific requests (deduped, most-asked first).`,
        },
      ],
      schema: summarySchema,
      maxTokens: 700,
    });
    return { ok: true, summary: out.summary, topRequests: out.topRequests };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : "The summary service didn't respond.",
    };
  }
}
