/**
 * <FieldError /> — inline validation message beneath a form field.
 *
 * Source of truth: Design System v2 §07.
 *   "Errors appear below in 13px brick. Success uses a small sage checkmark."
 *
 * Use with `aria-describedby` on the related input so screen readers
 * announce the error when the field is focused.
 *
 * Renders nothing when `message` is falsy — safe to mount conditionally
 * inside form layouts without flicker.
 */

import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

export type FieldErrorProps = ComponentPropsWithoutRef<"p"> & {
  message?: string | null;
};

export function FieldError({ id, className, message, ...rest }: FieldErrorProps) {
  if (!message) return null;
  return (
    <p
      id={id}
      role="alert"
      className={cn("text-caption text-brick mt-1.5 leading-tight", className)}
      {...rest}
    >
      {message}
    </p>
  );
}

/**
 * <FieldHint /> — neutral helper text. Same layout as FieldError but stone
 * grey; used for examples, units, secondary explanations.
 */
export function FieldHint({ id, className, children, ...rest }: ComponentPropsWithoutRef<"p">) {
  return (
    <p id={id} className={cn("text-caption text-stone mt-1.5 leading-tight", className)} {...rest}>
      {children}
    </p>
  );
}
