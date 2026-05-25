"use client";

/**
 * <Dialog /> — modal dialog built on Radix.
 *
 * Source of truth: Design System v2 §13 (motion).
 *   "Background fades to ink-overlay at 60% opacity (200ms). Modal scales up
 *    from 95% (250ms ease-out)."
 *
 * Radix handles focus trap, ESC to close, scroll lock, ARIA. We skin it with
 * haat tokens. Honours prefers-reduced-motion via globals.css base layer.
 *
 * Re-exports Radix parts so consumers compose:
 *   <Dialog><DialogTrigger/><DialogContent>...<DialogClose/></DialogContent></Dialog>
 */

import { X } from "@phosphor-icons/react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogPortal = DialogPrimitive.Portal;

export function DialogOverlay({
  className,
  ...rest
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn(
        "fixed inset-0 z-50 bg-ink/60",
        "data-[state=open]:animate-in data-[state=open]:fade-in-0",
        "data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
        className,
      )}
      {...rest}
    />
  );
}

export function DialogContent({
  className,
  children,
  showClose = true,
  ...rest
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { showClose?: boolean }) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        className={cn(
          "fixed start-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2",
          "w-[calc(100%-2rem)] max-w-lg",
          "bg-paper rounded-card border border-mist p-6 shadow-xl",
          "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
          "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
          className,
        )}
        {...rest}
      >
        {children}
        {showClose && (
          <DialogPrimitive.Close
            className={cn(
              "absolute end-4 top-4 rounded-input p-1 text-stone",
              "hover:bg-bone-d hover:text-ink transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder",
            )}
            aria-label="Close"
          >
            <X size={18} weight="regular" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

export function DialogHeader({ className, ...rest }: ComponentPropsWithoutRef<"div">) {
  return <div className={cn("mb-4 flex flex-col gap-1.5 pe-8", className)} {...rest} />;
}

export function DialogTitle({
  className,
  ...rest
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title className={cn("font-serif text-h3 text-ink", className)} {...rest} />
  );
}

export function DialogDescription({
  className,
  ...rest
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description className={cn("text-body-sm text-stone", className)} {...rest} />
  );
}

export function DialogFooter({ className, ...rest }: ComponentPropsWithoutRef<"div">) {
  return (
    <div
      className={cn("mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...rest}
    />
  );
}
