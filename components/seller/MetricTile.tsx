/**
 * <MetricTile /> — a single dashboard metric. Design System v2 §10 S-02.
 *
 * Paper card, large Fraunces number (a quiet editorial touch in an otherwise
 * functional dashboard), small Inter label, optional sub-line + sage/stone
 * trend hint.
 */

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function MetricTile({
  value,
  label,
  sub,
  trend,
}: {
  value: ReactNode;
  label: string;
  sub?: string;
  trend?: { direction: "up" | "down" | "flat"; text: string };
}) {
  return (
    <div className="bg-paper border-mist rounded-card border p-6">
      <div className="flex items-baseline gap-2">
        <span className="font-serif text-[28px] leading-none tracking-[-0.5px]">{value}</span>
        {trend && (
          <span
            className={cn(
              "text-caption",
              trend.direction === "up"
                ? "text-sage"
                : trend.direction === "down"
                  ? "text-brick"
                  : "text-stone",
            )}
          >
            {trend.direction === "up" ? "↑" : trend.direction === "down" ? "↓" : "·"} {trend.text}
          </span>
        )}
      </div>
      <p className="text-body-sm text-stone mt-2">{label}</p>
      {sub && <p className="text-caption text-stone mt-0.5">{sub}</p>}
    </div>
  );
}
