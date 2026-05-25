/**
 * <Card /> and parts — the surface primitive.
 *
 * Source of truth: Design System v2 §07.
 *   "paper background, mist border, 24px padding, 6px radius (rounded-card)".
 *
 * Variants:
 *   • paper (default) — white surface lifting off the bone canvas
 *   • tinted          — bone-d fill for quieter, secondary cards
 *
 * Composable parts (CardHeader / CardTitle / CardBody / CardFooter) are
 * optional — a plain <Card> with children works fine.
 */

import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

const cardVariants = cva("rounded-card border", {
  variants: {
    variant: {
      paper: "bg-paper border-mist",
      tinted: "bg-bone-d border-mist",
    },
    inset: {
      none: "",
      tight: "p-4",
      default: "p-6",
      roomy: "p-8",
    },
  },
  defaultVariants: {
    variant: "paper",
    inset: "default",
  },
});

export type CardProps = ComponentPropsWithoutRef<"div"> & VariantProps<typeof cardVariants>;

export function Card({ className, variant, inset, ...rest }: CardProps) {
  return <div className={cn(cardVariants({ variant, inset }), className)} {...rest} />;
}

export function CardHeader({ className, ...rest }: ComponentPropsWithoutRef<"div">) {
  return <div className={cn("mb-4 flex flex-col gap-1", className)} {...rest} />;
}

export function CardTitle({ className, ...rest }: ComponentPropsWithoutRef<"h3">) {
  return <h3 className={cn("font-serif text-h3 text-ink", className)} {...rest} />;
}

export function CardDescription({ className, ...rest }: ComponentPropsWithoutRef<"p">) {
  return <p className={cn("text-body-sm text-stone", className)} {...rest} />;
}

export function CardBody({ className, ...rest }: ComponentPropsWithoutRef<"div">) {
  return <div className={cn("text-body text-ink", className)} {...rest} />;
}

export function CardFooter({ className, ...rest }: ComponentPropsWithoutRef<"div">) {
  return <div className={cn("mt-6 flex items-center gap-3", className)} {...rest} />;
}

export { cardVariants };
