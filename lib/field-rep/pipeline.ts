/**
 * Field-rep pipeline classification — Plan P6.C011.
 *
 * Pure helpers that take an "augmented seller" (sellers row plus
 * counters for products published and orders received) and bucket
 * them into the four-stage funnel the rep dashboard surfaces:
 *
 *   signup       — KYC + bank not yet complete
 *   first_listing— signup complete, no published products yet
 *   first_order  — listings live, no orders yet
 *   activated    — at least one order received
 *
 * The "next step" descriptor is computed independently so the
 * pipeline row can show "what they need to do next" even after
 * they've moved out of the signup stage (e.g., a seller stuck at
 * "first listing" with no products still gets a clear nudge).
 */

import type { Seller } from "@/lib/db/schema";

export type PipelineStage = "signup" | "first_listing" | "first_order" | "activated";

export type PipelineSeller = Seller & {
  publishedProductCount: number;
  orderCount: number;
};

export function classifyStage(seller: PipelineSeller): PipelineStage {
  if (seller.orderCount > 0) return "activated";
  if (seller.publishedProductCount > 0) return "first_order";
  if (seller.onboardingCompletedAt !== null) return "first_listing";
  return "signup";
}

export function stageLabel(stage: PipelineStage): string {
  if (stage === "signup") return "Signup";
  if (stage === "first_listing") return "Awaiting first listing";
  if (stage === "first_order") return "Awaiting first order";
  return "Activated";
}

export function stageTone(stage: PipelineStage): "neutral" | "amber" | "sage" {
  if (stage === "activated") return "sage";
  if (stage === "signup") return "neutral";
  return "amber";
}

/**
 * Histogram across the four stages, in canonical order. Stages
 * with zero count still appear — the rep dashboard renders the
 * full strip so the layout doesn't jump as sellers progress.
 */
export function stageHistogram(
  rows: PipelineSeller[],
): Array<{ stage: PipelineStage; count: number }> {
  const counts: Record<PipelineStage, number> = {
    signup: 0,
    first_listing: 0,
    first_order: 0,
    activated: 0,
  };
  for (const row of rows) {
    counts[classifyStage(row)]++;
  }
  return (["signup", "first_listing", "first_order", "activated"] as const).map((s) => ({
    stage: s,
    count: counts[s],
  }));
}

/**
 * Concrete next-step descriptor — what the rep should *do next*
 * for this seller. Mirrors the seller signup state machine for
 * the signup stage, then falls through to listings / orders.
 *
 * Returns both a short label (for the pipeline row pill) and a
 * URL the rep can click into. Identity + GST steps point at the
 * rep-mode pages where the rep can drive OTP/verification with
 * the seller present.
 */
export function nextStep(seller: PipelineSeller): { label: string; href: string | null } {
  if (!seller.businessName || !seller.pincode) {
    return { label: "Business basics", href: `/field-rep/onboard/${seller.id}/business` };
  }
  if (!(seller.aadhaarVerified || seller.panVerified)) {
    return { label: "Identity verification", href: `/field-rep/onboard/${seller.id}/identity` };
  }
  if (!seller.bankAccountId) {
    return { label: "Bank account", href: `/field-rep/onboard/${seller.id}/bank` };
  }
  if (seller.onboardingCompletedAt === null) {
    return { label: "Finish signup", href: `/field-rep/onboard/${seller.id}` };
  }
  if (seller.publishedProductCount === 0) {
    return { label: "First listing", href: `/field-rep/onboard/${seller.id}/listings` };
  }
  if (seller.publishedProductCount < 3) {
    return {
      label: `Next listing (${seller.publishedProductCount}/3)`,
      href: `/field-rep/onboard/${seller.id}/listings`,
    };
  }
  if (seller.orderCount === 0) {
    return { label: "Awaiting first order", href: null };
  }
  return { label: "Activated", href: null };
}
