/**
 * <PriceBlock /> — the price treatment.
 *
 * Source of truth: Design System v2 §07 + Developer Build Spec §8.2.
 *
 * "The single most important visual on a product page. One bold number.
 *  No struck-through original price. No '+ taxes & fees TBD'."
 *
 * The number shown is the buyer-facing LIST price (the same one the
 * product card shows). Shipping/duty/tax context is the caller's job —
 * the optional pill covers the two total-level states used on cart and
 * checkout surfaces where the number IS the delivered total.
 *
 * Currency formatting MUST go through lib/i18n/format.ts (P1.C048) — this
 * component accepts a pre-formatted string so it stays presentational and
 * locale-correct. Never hand-format here.
 *
 * Props:
 *   • formattedPrice — already-localised string, e.g. "$84.00", "₹4,200"
 *   • pill — "none" (default): just the number;
 *            "inclusive": sage "shipping & duties included" (totals only);
 *            "duties": amber "duties may apply" warning
 *   • size — sm | md | lg (lg = product detail hero)
 */

import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

export type PriceBlockProps = Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  formattedPrice: string;
  pill?: "none" | "inclusive" | "duties";
  size?: "sm" | "md" | "lg";
};

const priceSize = {
  sm: "text-[24px]",
  md: "text-[32px]",
  lg: "text-price", // 44px from the type scale
} as const;

export function PriceBlock({
  formattedPrice,
  pill = "none",
  size = "lg",
  className,
  ...rest
}: PriceBlockProps) {
  return (
    <div className={cn("flex flex-col items-start gap-3", className)} {...rest}>
      <p className={cn("font-serif text-ink leading-none tracking-[-1px]", priceSize[size])}>
        {formattedPrice}
      </p>
      {pill === "inclusive" && (
        <span className="bg-sage-l text-sage inline-flex items-center gap-1 rounded-pill px-3 py-1 text-[11px] font-semibold tracking-[0.5px]">
          <span aria-hidden>✓</span>
          Shipping &amp; duties included — no surprises at delivery
        </span>
      )}
      {pill === "duties" && (
        <span className="bg-amber-l text-amber inline-flex items-center gap-1 rounded-pill px-3 py-1 text-[11px] font-semibold tracking-[0.5px]">
          Duties may apply at delivery
        </span>
      )}
    </div>
  );
}
