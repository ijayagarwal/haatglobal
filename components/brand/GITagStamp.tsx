/**
 * <GITagStamp /> — Geographical Indication certification mark.
 *
 * Source of truth: Design System v2 §07 + §05 (reserved colour).
 *
 * THE most protected component in haat. It uses BRASS — a colour reserved
 * exclusively for GI Tag stamps and used nowhere else in the entire product.
 * Dilution destroys trust. The brass-guard script (scripts/check-brass.ts)
 * enforces that brass utilities only appear in this file.
 *
 * Treatment: aged brass border (1.5px) + brass uppercase Fraunces text +
 * faint brass-tint background + ◆ diamond glyph prefix. Stamp-like 2px radius.
 *
 * Only render this when a listing has gi_tag_certified === true AND a verified
 * certificate. Never decorative.
 *
 * Props:
 *   • region — the GI region/product, e.g. "Kashmir Pashmina". When present,
 *     renders "◆ {REGION} · GI". When absent, renders "◆ GI CERTIFIED".
 *   • size — sm | md (default md)
 */

import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

export type GITagStampProps = ComponentPropsWithoutRef<"span"> & {
  region?: string;
  size?: "sm" | "md";
};

export function GITagStamp({ region, size = "md", className, ...rest }: GITagStampProps) {
  const label = region ? `${region} · GI` : "GI Certified";
  return (
    <span
      // brass-guard:allow — this is the ONLY sanctioned use of brass tokens
      className={cn(
        "inline-flex items-center gap-1.5",
        "border-brass bg-brass-l text-brass border-[1.5px]",
        "rounded-xs font-serif font-medium uppercase",
        "tracking-[1.5px]",
        size === "sm" ? "px-2 py-0.5 text-[10px]" : "px-3 py-1 text-[12px]",
        className,
      )}
      // Accessible: announce as a certification, not just decorative text
      role="img"
      aria-label={`Geographical Indication certified${region ? `: ${region}` : ""}`}
      {...rest}
    >
      <span aria-hidden className="text-[0.7em] leading-none">
        ◆
      </span>
      {label}
    </span>
  );
}
