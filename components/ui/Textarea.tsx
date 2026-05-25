/**
 * <Textarea /> — multi-line text input.
 *
 * Shares the same boxed / underline variants as <Input />. Default is boxed
 * since textareas are most often used in seller / B2B / RFQ forms where
 * boxed inputs apply.
 */

import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

const textareaVariants = cva(
  [
    "w-full font-sans text-base text-ink placeholder:text-stone resize-y",
    "transition-colors duration-150 ease-[var(--ease-signature)]",
    "focus:outline-none",
    "disabled:cursor-not-allowed disabled:opacity-60",
  ],
  {
    variants: {
      variant: {
        underline: ["bg-transparent border-0 border-b border-ink px-0 py-2", "focus:border-madder"],
        boxed: ["bg-paper border border-mist rounded-input px-4 py-3", "focus:border-ink"],
      },
      state: {
        default: "",
        error: "",
        success: "",
      },
    },
    compoundVariants: [
      { variant: "underline", state: "error", class: "border-brick focus:border-brick" },
      { variant: "boxed", state: "error", class: "border-brick focus:border-brick" },
      { variant: "underline", state: "success", class: "border-sage focus:border-sage" },
      { variant: "boxed", state: "success", class: "border-sage focus:border-sage" },
    ],
    defaultVariants: {
      variant: "boxed",
      state: "default",
    },
  },
);

export type TextareaProps = ComponentPropsWithoutRef<"textarea"> &
  VariantProps<typeof textareaVariants>;

export function Textarea({ className, variant, state, rows = 4, ...rest }: TextareaProps) {
  return (
    <textarea
      rows={rows}
      className={cn(textareaVariants({ variant, state }), className)}
      aria-invalid={state === "error" || undefined}
      {...rest}
    />
  );
}

export { textareaVariants };
