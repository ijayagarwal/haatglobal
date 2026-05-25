/**
 * <Input /> — text input atom.
 *
 * Source of truth: Design System v2 §07.
 *
 * Two visual variants per surface family:
 *   • underline (buyer surfaces): no box, 1px ink underline, bone background
 *   • boxed     (seller / B2B / forms): paper bg, mist border, 4px radius
 *
 * Sizes:
 *   • md (48px) — mobile-friendly default tap target
 *   • sm (36px) — compact contexts
 *
 * Validation visual states are conveyed via `state` prop and ARIA:
 *   • default | error | success
 * Errors should be surfaced via <FieldError /> beneath the input AND with
 * aria-describedby pointing at it.
 */

import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

const inputVariants = cva(
  [
    "w-full font-sans text-base text-ink placeholder:text-stone",
    "transition-colors duration-150 ease-[var(--ease-signature)]",
    "focus:outline-none",
    "disabled:cursor-not-allowed disabled:opacity-60",
  ],
  {
    variants: {
      variant: {
        underline: ["bg-transparent border-0 border-b border-ink px-0", "focus:border-madder"],
        boxed: ["bg-paper border border-mist rounded-input", "focus:border-ink"],
      },
      size: {
        sm: "h-9 text-[13px]",
        md: "h-12 text-[15px]",
      },
      state: {
        default: "",
        error: "",
        success: "",
      },
    },
    compoundVariants: [
      // boxed inputs need horizontal padding; underline doesn't
      { variant: "boxed", size: "sm", class: "px-3" },
      { variant: "boxed", size: "md", class: "px-4" },
      // error state overrides border colour
      { variant: "underline", state: "error", class: "border-brick focus:border-brick" },
      { variant: "boxed", state: "error", class: "border-brick focus:border-brick" },
      // success
      { variant: "underline", state: "success", class: "border-sage focus:border-sage" },
      { variant: "boxed", state: "success", class: "border-sage focus:border-sage" },
    ],
    defaultVariants: {
      variant: "boxed",
      size: "md",
      state: "default",
    },
  },
);

export type InputProps = Omit<ComponentPropsWithoutRef<"input">, "size"> &
  VariantProps<typeof inputVariants>;

export function Input({ className, variant, size, state, type = "text", ...rest }: InputProps) {
  return (
    <input
      type={type}
      className={cn(inputVariants({ variant, size, state }), className)}
      aria-invalid={state === "error" || undefined}
      {...rest}
    />
  );
}

export { inputVariants };
