/**
 * <TierBadge /> — seller trust-tier mark.
 *
 * Source of truth: Design System v2 §07 + Developer Build Spec §10.
 *
 * Three tiers:
 *   • new      (Tier 0) — renders NOTHING (no badge; the seller just appears)
 *   • verified (Tier 1) — sage OUTLINED pill with ✓
 *   • trade    (Tier 2) — solid INDIGO pill with ★ (B2B-eligible, audited)
 *
 * The earlier "✓✓" double-tick is retired (it was a WhatsApp reference made
 * redundant by deferring WhatsApp). Star ★ is the universal "best of" signal,
 * echoing Etsy's "Star Seller".
 *
 * Visible everywhere a seller is shown: product cards, search results, story
 * pages, RFQ quote cards.
 */

import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

export type SellerTier = "new" | "verified" | "trade";

export type TierBadgeProps = ComponentPropsWithoutRef<"span"> & {
  tier: SellerTier;
  size?: "sm" | "md";
};

export function TierBadge({ tier, size = "md", className, ...rest }: TierBadgeProps) {
  // Tier 0 (new) shows no badge by design.
  if (tier === "new") return null;

  const sizeClasses = size === "sm" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]";

  if (tier === "verified") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1",
          "border-sage bg-sage-l text-sage border",
          "rounded-pill font-sans font-semibold tracking-[0.3px]",
          sizeClasses,
          className,
        )}
        role="img"
        aria-label="haat verified seller"
        {...rest}
      >
        <span aria-hidden className="leading-none">
          ✓
        </span>
        haat verified
      </span>
    );
  }

  // trade
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1",
        "bg-indigo text-paper",
        "rounded-pill font-sans font-semibold tracking-[0.3px]",
        sizeClasses,
        className,
      )}
      role="img"
      aria-label="haat trade seller — B2B verified"
      {...rest}
    >
      <span aria-hidden className="text-[0.85em] leading-none">
        ★
      </span>
      haat trade
    </span>
  );
}
