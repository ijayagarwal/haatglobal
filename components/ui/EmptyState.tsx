/**
 * <EmptyState /> — Design System v2 §12.
 *
 * Every empty state is a small editorial moment: an optional illustration/icon
 * slot, a Fraunces serif headline, a one-line suggestion, and an optional CTA.
 * Never a generic spinner-and-text combo.
 */

import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type EmptyStateProps = ComponentPropsWithoutRef<"div"> & {
  /** Serif headline — the editorial line (e.g. "Your cart is waiting to be filled."). */
  title: string;
  /** One-line body / suggestion. */
  description?: ReactNode;
  /** Optional leading visual (icon or illustration). */
  icon?: ReactNode;
  /** Optional action (Button, Link). */
  action?: ReactNode;
  align?: "center" | "start";
};

export function EmptyState({
  title,
  description,
  icon,
  action,
  align = "center",
  className,
  ...rest
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 py-16",
        align === "center" ? "items-center text-center" : "items-start text-start",
        className,
      )}
      {...rest}
    >
      {icon && <div className="text-mist mb-1">{icon}</div>}
      <h2 className="font-serif text-h3 text-ink">{title}</h2>
      {description && <p className="text-body-sm text-stone max-w-sm">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
