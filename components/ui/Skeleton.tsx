/**
 * <Skeleton /> — loading placeholder. Design System v2 §12 / §13.
 *
 * Bone-darker block with a 1.5s shimmer. The shimmer is disabled under
 * prefers-reduced-motion (handled globally in globals.css, which zeroes
 * animation-duration). Prefer skeletons over spinners.
 *
 * The shimmer keyframes are defined here as a styled-jsx-free inline <style>
 * via a utility class added to globals — see the `animate-shimmer` usage.
 */

import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

export function Skeleton({ className, ...rest }: ComponentPropsWithoutRef<"div">) {
  return (
    <div
      aria-hidden
      className={cn(
        "bg-bone-d relative overflow-hidden rounded-input",
        "before:absolute before:inset-0 before:-translate-x-full",
        "before:bg-gradient-to-r before:from-transparent before:via-paper/50 before:to-transparent",
        "before:animate-[shimmer_1.5s_infinite]",
        className,
      )}
      {...rest}
    />
  );
}

/** Convenience: a stack of text-line skeletons. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          // biome-ignore lint/suspicious/noArrayIndexKey: static count, order fixed
          key={i}
          className={cn("h-4", i === lines - 1 ? "w-2/3" : "w-full")}
        />
      ))}
    </div>
  );
}
