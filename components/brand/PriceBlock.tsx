/**
 * <PriceBlock /> — the "No Surprises" price treatment.
 *
 * Source of truth: Design System v2 §07 + Developer Build Spec §8.2.
 *
 * "The single most important visual on a product page. One bold number. One
 *  reassuring badge. No struck-through original price. No tiny shipping cost
 *  in grey. No '+ taxes & fees TBD'."
 *
 * The price shown is the FINAL landed cost (product + shipping + duty + tax).
 * The sage pill is haat's commercial promise rendered visually.
 *
 * Currency formatting MUST go through lib/i18n/format.ts (P1.C048) — this
 * component accepts a pre-formatted string so it stays presentational and
 * locale-correct. Never hand-format here.
 *
 * Props:
 *   • formattedPrice — already-localised string, e.g. "$84.00", "₹4,200"
 *   • inclusive — true (default) shows the sage "included" pill;
 *                 false shows the amber "duties may apply" warning (rare
 *                 destinations where DDP isn't possible, per §8.2)
 *   • size — sm | md | lg (lg = product detail hero)
 */

import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

export type PriceBlockProps = Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  formattedPrice: string;
  inclusive?: boolean;
  size?: "sm" | "md" | "lg";
};

const priceSize = {
  sm: "text-[24px]",
  md: "text-[32px]",
  lg: "text-price", // 44px from the type scale
} as const;

export function PriceBlock({
  formattedPrice,
  inclusive = true,
  size = "lg",
  className,
  ...rest
}: PriceBlockProps) {
  return (
    <div className={cn("flex flex-col items-start gap-3", className)} {...rest}>
      <p className={cn("font-serif text-ink leading-none tracking-[-1px]", priceSize[size])}>
        {formattedPrice}
      </p>
      {inclusive ? (
        <span className="bg-sage-l text-sage inline-flex items-center gap-1 rounded-pill px-3 py-1 text-[11px] font-semibold tracking-[0.5px]">
          <span aria-hidden>✓</span>
          Shipping &amp; duties included — no surprises at delivery
        </span>
      ) : (
        <span className="bg-amber-l text-amber inline-flex items-center gap-1 rounded-pill px-3 py-1 text-[11px] font-semibold tracking-[0.5px]">
          Duties may apply at delivery
        </span>
      )}
    </div>
  );
}
