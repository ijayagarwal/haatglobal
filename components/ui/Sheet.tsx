"use client";

/**
 * <Sheet /> — slide-over panel built on Radix Dialog.
 *
 * Used for the cart drawer (slides from end/right per Design System §13) and
 * the seller order-detail drawer (slides from end, ~40% width per §10 S-04).
 *
 * Motion: slide from edge (300ms, signature easing). Honours
 * prefers-reduced-motion via globals.css base layer.
 */

import { X } from "@phosphor-icons/react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;
export const SheetPortal = DialogPrimitive.Portal;

const sheetVariants = cva(
  [
    "fixed z-50 bg-paper shadow-xl flex flex-col",
    "data-[state=open]:animate-in data-[state=closed]:animate-out",
    "data-[state=closed]:duration-300 data-[state=open]:duration-300",
  ],
  {
    variants: {
      side: {
        // logical-ish: we use end (right in LTR) by default for cart/order drawers
        end: [
          "inset-y-0 end-0 h-full w-full sm:max-w-md border-s border-mist",
          "data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right",
        ],
        start: [
          "inset-y-0 start-0 h-full w-full sm:max-w-md border-e border-mist",
          "data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left",
        ],
        bottom: [
          "inset-x-0 bottom-0 w-full max-h-[85vh] border-t border-mist rounded-t-card",
          "data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom",
        ],
      },
    },
    defaultVariants: { side: "end" },
  },
);

export function SheetContent({
  className,
  children,
  side,
  showClose = true,
  ...rest
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Content> &
  VariantProps<typeof sheetVariants> & { showClose?: boolean }) {
  return (
    <SheetPortal>
      <DialogPrimitive.Overlay
        className={cn(
          "fixed inset-0 z-50 bg-ink/60",
          "data-[state=open]:animate-in data-[state=open]:fade-in-0",
          "data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
        )}
      />
      <DialogPrimitive.Content className={cn(sheetVariants({ side }), className)} {...rest}>
        {showClose && (
          <DialogPrimitive.Close
            className={cn(
              "absolute end-3 top-3 rounded-input text-stone",
              // 44×44 tap target — was p-1 (~24×24), which is below
              // Apple HIG (44pt) and Material (48dp) minimums on touch.
              "inline-flex h-11 w-11 items-center justify-center",
              "hover:bg-bone-d hover:text-ink transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder",
            )}
            aria-label="Close"
          >
            <X size={18} weight="regular" />
          </DialogPrimitive.Close>
        )}
        {children}
      </DialogPrimitive.Content>
    </SheetPortal>
  );
}

export function SheetHeader({ className, ...rest }: ComponentPropsWithoutRef<"div">) {
  return <div className={cn("border-mist border-b px-6 py-5 pe-12", className)} {...rest} />;
}

export function SheetTitle({
  className,
  ...rest
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title className={cn("font-serif text-h3 text-ink", className)} {...rest} />
  );
}

export function SheetDescription({
  className,
  ...rest
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn("text-body-sm text-stone mt-1", className)}
      {...rest}
    />
  );
}

export function SheetBody({ className, ...rest }: ComponentPropsWithoutRef<"div">) {
  return <div className={cn("flex-1 overflow-y-auto px-6 py-5", className)} {...rest} />;
}

export function SheetFooter({ className, ...rest }: ComponentPropsWithoutRef<"div">) {
  return (
    <div
      className={cn(
        // Bottom padding adds env(safe-area-inset-bottom) on top of the
        // visual 20px so the footer buttons (Checkout, View cart, etc.)
        // clear the iPhone home indicator. Inline calc rather than the
        // pb-safe-bar utility because the bar variant pads to 12px
        // (denser); the sheet footer keeps the 20px py-5 rhythm.
        "border-mist border-t px-6 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0))] flex flex-col gap-2",
        className,
      )}
      {...rest}
    />
  );
}
