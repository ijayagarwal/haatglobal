/**
 * <Badge /> — small non-interactive status label.
 *
 * Generic atom for statuses (order status, listing status, etc.). NOT for
 * seller tiers (use <TierBadge />, P1.C022) or GI Tags (use <GITagStamp />,
 * P1.C021) — those are brand-reserved and live under components/brand.
 *
 * Functional colours only, used sparingly per Design System v2 §05.
 */

import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  [
    "inline-flex items-center gap-1.5",
    "rounded-pill font-sans font-medium",
    "text-[11px] leading-none tracking-[0.3px]",
    "px-2.5 py-1",
  ],
  {
    variants: {
      tone: {
        neutral: "bg-bone-d text-stone border border-mist",
        ink: "bg-ink text-paper",
        sage: "bg-sage-l text-sage border border-sage/40",
        amber: "bg-amber-l text-amber border border-amber/40",
        brick: "bg-brick-l text-brick border border-brick/40",
        indigo: "bg-indigo-l text-indigo border border-indigo/30",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  },
);

export type BadgeProps = ComponentPropsWithoutRef<"span"> & VariantProps<typeof badgeVariants>;

export function Badge({ className, tone, children, ...rest }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...rest}>
      {children}
    </span>
  );
}

export { badgeVariants };
