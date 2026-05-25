/**
 * <Label /> — form field label.
 *
 * Source of truth: Design System v2 §07.
 *   "Labels float above. 13px secondary text on buyer surfaces."
 *
 * Always above the field, never placeholder-only (a11y / WCAG 2.1).
 */

import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

export type LabelProps = ComponentPropsWithoutRef<"label"> & {
  /** Render a small required-asterisk after the label text. */
  required?: boolean;
};

export function Label({ className, children, required, ...rest }: LabelProps) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: generic primitive; caller provides htmlFor
    <label className={cn("text-body-sm text-stone font-medium leading-tight", className)} {...rest}>
      {children}
      {required && (
        <span aria-hidden className="text-madder ms-1">
          *
        </span>
      )}
    </label>
  );
}
