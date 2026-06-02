/**
 * Quote-comparison filter + sort + best-match — Plan P5.C036-039.
 *
 * Pure helpers consumed by the buyer comparison page. The page is
 * a server component; the filter/sort widget lives in a client
 * component that re-renders via URL search params. Both sides
 * import these helpers so the math is identical regardless of
 * which side runs it.
 *
 * Best-match logic:
 *   • Use the matcher's `aiRankScore` (written at invite time)
 *     as the primary signal — the AI already evaluated this
 *     seller against the RFQ's specs.
 *   • Tie-break on submittedAt (earlier = better; rewards
 *     responsiveness).
 *   • If no quotes have an aiRankScore (unusual — only happens
 *     if the matcher fell back to deterministic + the deterministic
 *     fallback assigned 0.5 to everyone), use lowest unit price as
 *     proxy.
 */

export type QuoteForComparison = {
  quoteId: string;
  status: "invited" | "submitted" | "countered" | "accepted" | "declined" | "withdrawn" | "expired";
  unitPriceUsdMinor: number | null;
  moq: number | null;
  leadTimeDays: number | null;
  certificationsHeld: string[];
  aiRankScore: number | null;
  submittedAt: Date | null;
};

export type QuoteFilters = {
  /** Only show quotes that include at least one of these tags.
   *  "samples" = seller's notes/attachments imply sample feasibility
   *   (today: always true — sample logic lands P5.C046+). */
  hasSamples?: boolean;
  /** Filter to quotes whose certificationsHeld covers every entry
   *  in `requiredCertifications`. */
  meetsAllCerts?: boolean;
  /** Filter to quotes at-or-below the RFQ's target unit price. */
  withinTargetPrice?: boolean;
};

export type QuoteSort = "best-match" | "lowest-price" | "fastest-delivery";

export type ComparisonContext = {
  /** RFQ-required certifications — to support the meetsAllCerts
   *  filter without re-fetching. */
  requiredCertifications: string[];
  /** RFQ target unit price in USD minor units, if specified. */
  targetUnitPriceUsdMinor: number | null;
};

/**
 * Apply the buyer's chip filters. Returns a new array.
 */
export function filterQuotes<T extends QuoteForComparison>(
  quotes: T[],
  filters: QuoteFilters,
  ctx: ComparisonContext,
): T[] {
  return quotes.filter((q) => {
    if (filters.meetsAllCerts) {
      const held = new Set(q.certificationsHeld);
      if (!ctx.requiredCertifications.every((c) => held.has(c))) {
        return false;
      }
    }
    if (filters.withinTargetPrice) {
      if (
        ctx.targetUnitPriceUsdMinor == null ||
        q.unitPriceUsdMinor == null ||
        q.unitPriceUsdMinor > ctx.targetUnitPriceUsdMinor
      ) {
        return false;
      }
    }
    if (filters.hasSamples) {
      // Sample-feasibility lands at P5.C046+; today every quote is
      // sample-eligible (trade-tier sellers all offer the $1
      // sample). Keep the chip for forward-compat.
    }
    return true;
  });
}

/**
 * Sort by the chosen order. Returns a new array — does not mutate.
 * Quotes missing the sort dimension fall to the end.
 */
export function sortQuotes<T extends QuoteForComparison>(quotes: T[], sort: QuoteSort): T[] {
  const copy = [...quotes];
  if (sort === "best-match") {
    copy.sort((a, b) => {
      const aScore = a.aiRankScore ?? -1;
      const bScore = b.aiRankScore ?? -1;
      if (bScore !== aScore) return bScore - aScore;
      // Tie-break on earliest submission.
      const aAt = a.submittedAt ? new Date(a.submittedAt).getTime() : Number.POSITIVE_INFINITY;
      const bAt = b.submittedAt ? new Date(b.submittedAt).getTime() : Number.POSITIVE_INFINITY;
      return aAt - bAt;
    });
  } else if (sort === "lowest-price") {
    copy.sort((a, b) => {
      const aP = a.unitPriceUsdMinor ?? Number.POSITIVE_INFINITY;
      const bP = b.unitPriceUsdMinor ?? Number.POSITIVE_INFINITY;
      return aP - bP;
    });
  } else {
    copy.sort((a, b) => {
      const aD = a.leadTimeDays ?? Number.POSITIVE_INFINITY;
      const bD = b.leadTimeDays ?? Number.POSITIVE_INFINITY;
      return aD - bD;
    });
  }
  return copy;
}

/**
 * Identify the AI's top-pick quote among the visible cohort. Used
 * for the indigo "Best match" ribbon. Returns the quoteId or null
 * if no clear pick exists (e.g. all aiRankScores are null OR all
 * are identical at 0).
 */
export function bestMatchQuoteId<T extends QuoteForComparison>(quotes: T[]): string | null {
  let best: T | null = null;
  for (const q of quotes) {
    if (q.aiRankScore == null || q.aiRankScore <= 0) continue;
    if (!best || (q.aiRankScore as number) > (best.aiRankScore as number)) {
      best = q;
    }
  }
  return best?.quoteId ?? null;
}

/**
 * Count how many of the RFQ's required certifications this quote
 * claims. Returns "x of y" + a boolean covers-all flag for the
 * card's cert badge.
 */
export function certCoverage(
  quote: QuoteForComparison,
  ctx: ComparisonContext,
): { held: number; required: number; coversAll: boolean } {
  const heldSet = new Set(quote.certificationsHeld);
  const required = ctx.requiredCertifications.length;
  const held = ctx.requiredCertifications.filter((c) => heldSet.has(c)).length;
  return {
    held,
    required,
    coversAll: required > 0 && held === required,
  };
}
