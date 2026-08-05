/**
 * <Button /> — the primary action atom.
 *
 * Source of truth: Design System v2 §07.
 *
 * Four visual variants:
 *   • primary-ink     — buyer surfaces; ink bg, paper text. Default.
 *   • primary-indigo  — B2B surfaces; indigo bg, paper text.
 *   • secondary       — paper bg with ink border + text.
 *   • ghost           — no background, ink underline. Inline reading actions.
 *
 * Three sizes: sm (36px), md (48px default), lg (56px hero).
 *
 * Radius: 3px (haat default — squared, editorial; never pill).
 *
 * Microcopy convention: verb-first and specific ("Bring this home" not
 * "Add to cart"). Component doesn't enforce — that's a code-review rule —
 * but JSDoc reminds.
 *
 * Supports `asChild` (Radix Slot) so a Link/anchor can inherit the styling.
 */

import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  // Base — applies to every variant
  [
    "inline-flex items-center justify-center gap-2",
    "rounded-button font-sans font-medium",
    // Colour AND transform: on touch there is no hover, so the press itself
    // has to be the feedback. Without the scale a tap read as nothing
    // happening until the next page painted.
    "transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-signature)]",
    // Drops the ~300ms tap delay so the press state shows immediately.
    "touch-manipulation",
    "active:scale-[0.98] disabled:active:scale-100",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder",
    "disabled:cursor-not-allowed disabled:opacity-50",
    "select-none whitespace-nowrap",
  ],
  {
    variants: {
      variant: {
        "primary-ink": ["bg-ink text-paper", "hover:bg-ink-soft", "active:bg-ink-soft"],
        "primary-indigo": ["bg-indigo text-paper", "hover:bg-indigo-d", "active:bg-indigo-d"],
        secondary: ["bg-paper text-ink border border-ink", "hover:bg-bone-d", "active:bg-bone-d"],
        ghost: [
          "bg-transparent text-ink",
          "rounded-none border-b border-ink px-0",
          "hover:text-madder hover:border-madder",
        ],
      },
      size: {
        sm: "h-9 px-3 text-[13px]",
        md: "h-12 px-6 text-[15px]",
        lg: "h-14 px-8 text-[16px]",
      },
      fullWidth: {
        true: "w-full",
        false: "",
      },
    },
    compoundVariants: [
      // Ghost variant: keep height auto, drop horizontal padding
      { variant: "ghost", size: "sm", class: "h-auto px-0 text-[13px] py-1" },
      { variant: "ghost", size: "md", class: "h-auto px-0 text-[15px] py-1" },
      { variant: "ghost", size: "lg", class: "h-auto px-0 text-[16px] py-1" },
    ],
    defaultVariants: {
      variant: "primary-ink",
      size: "md",
      fullWidth: false,
    },
  },
);

export type ButtonProps = ComponentPropsWithoutRef<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Render as a child element (e.g., Next.js Link) inheriting button styling. */
    asChild?: boolean;
    /** Optional loading state — disables interaction; consumer renders spinner if needed. */
    isLoading?: boolean;
  };

export function Button({
  className,
  variant,
  size,
  fullWidth,
  asChild = false,
  isLoading = false,
  disabled,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  // Slot doesn't accept `type`; only pass to native button.
  const nativeProps = asChild ? rest : { type, ...rest };
  return (
    <Comp
      className={cn(buttonVariants({ variant, size, fullWidth }), className)}
      data-loading={isLoading || undefined}
      aria-busy={isLoading || undefined}
      disabled={!asChild && (disabled || isLoading)}
      {...nativeProps}
    >
      {children}
    </Comp>
  );
}

export { buttonVariants };
