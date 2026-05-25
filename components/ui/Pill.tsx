/**
 * <Pill /> — interactive filter / sort chip.
 *
 * Used in category filter rows, B2B quote filters, review filters. Renders as
 * a button. Selected state uses ink fill (the haat "active" convention);
 * unselected is a quiet mist-bordered chip. Optional trailing count.
 *
 * Design System v2 §09 (category filters), §11 (B2B quote filters).
 */

import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

const pillVariants = cva(
  [
    "inline-flex items-center gap-1.5",
    "rounded-pill font-sans font-medium text-[13px] leading-none",
    "px-3.5 py-2",
    "transition-colors duration-150 ease-[var(--ease-signature)]",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder",
    "disabled:cursor-not-allowed disabled:opacity-50",
  ],
  {
    variants: {
      selected: {
        true: "bg-ink text-paper border border-ink",
        false: "bg-paper text-ink border border-mist hover:border-stone",
      },
    },
    defaultVariants: {
      selected: false,
    },
  },
);

export type PillProps = Omit<ComponentPropsWithoutRef<"button">, "aria-pressed"> &
  VariantProps<typeof pillVariants> & {
    /** Optional trailing count, e.g. "GI Certified (12)". */
    count?: number;
  };

export function Pill({
  className,
  selected,
  count,
  children,
  type = "button",
  ...rest
}: PillProps) {
  return (
    <button
      type={type}
      aria-pressed={selected ?? false}
      className={cn(pillVariants({ selected }), className)}
      {...rest}
    >
      {children}
      {typeof count === "number" && (
        <span className={cn("tabular-nums", selected ? "text-paper/70" : "text-stone")}>
          ({count})
        </span>
      )}
    </button>
  );
}

export { pillVariants };
