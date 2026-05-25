/**
 * <ExportReadinessScore /> — the per-listing trust meter.
 *
 * Source of truth: Design System v2 §07 + Developer Build Spec §10.2.
 *
 * A small, calm 0–100 pill with a thin track that fills to the score.
 * Colour by band: sage (≥70), amber (40–69), stone (<40).
 *
 * When a `breakdown` is provided, the pill becomes an expandable disclosure
 * (native <details> — zero-JS, accessible, SSR-safe) revealing the component
 * scores. Without a breakdown it renders as a static pill.
 *
 * Score is computed by lib/listing/export-readiness.ts (P2.C086); this is the
 * presentational component only.
 */

import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type ErsBreakdownItem = {
  label: string;
  earned: number;
  max: number;
};

// HTMLAttributes<HTMLElement> is the common base for both <div> and <details>,
// so `...rest` spreads cleanly onto whichever wrapper we render.
export type ExportReadinessScoreProps = Omit<HTMLAttributes<HTMLElement>, "children"> & {
  score: number; // 0–100
  breakdown?: ErsBreakdownItem[];
  size?: "sm" | "md";
};

function band(score: number): { text: string; fill: string; track: string } {
  if (score >= 70) return { text: "text-sage", fill: "bg-sage", track: "bg-sage/20" };
  if (score >= 40) return { text: "text-amber", fill: "bg-amber", track: "bg-amber/20" };
  return { text: "text-stone", fill: "bg-stone", track: "bg-stone/20" };
}

function PillInner({ score, size }: { score: number; size: "sm" | "md" }) {
  const { text, fill, track } = band(score);
  const trackWidth = size === "sm" ? "w-12" : "w-16";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2",
        "bg-paper border-mist rounded-pill border",
        size === "sm" ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-[12px]",
      )}
    >
      <span className="text-stone">Export ready</span>
      <span className={cn("h-1 overflow-hidden rounded-pill", track, trackWidth)} aria-hidden>
        <span
          className={cn("block h-full rounded-pill", fill)}
          style={{ width: `${Math.max(0, Math.min(100, score))}%` }}
        />
      </span>
      <span className={cn("font-mono font-semibold tabular-nums", text)}>{score}/100</span>
    </span>
  );
}

export function ExportReadinessScore({
  score,
  breakdown,
  size = "md",
  className,
  ...rest
}: ExportReadinessScoreProps) {
  const rounded = Math.round(score);
  const ariaLabel = `Export readiness score: ${rounded} out of 100`;

  if (!breakdown || breakdown.length === 0) {
    return (
      <div className={cn("inline-block", className)} role="img" aria-label={ariaLabel} {...rest}>
        <PillInner score={rounded} size={size} />
      </div>
    );
  }

  return (
    <details className={cn("group inline-block", className)} {...rest}>
      <summary
        className="list-none [&::-webkit-details-marker]:hidden cursor-pointer rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
        aria-label={ariaLabel}
      >
        <PillInner score={rounded} size={size} />
      </summary>
      <div className="bg-paper border-mist rounded-card mt-2 w-72 border p-4 shadow-sm">
        <p className="text-label text-stone mb-3 uppercase">Score breakdown</p>
        <ul className="flex flex-col gap-2">
          {breakdown.map((item) => (
            <li key={item.label} className="flex items-center justify-between gap-3">
              <span className="text-caption text-ink">{item.label}</span>
              <span
                className={cn(
                  "font-mono text-caption tabular-nums",
                  item.earned >= item.max ? "text-sage" : "text-stone",
                )}
              >
                {item.earned}/{item.max}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
