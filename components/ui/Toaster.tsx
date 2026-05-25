"use client";

/**
 * <Toaster /> — toast host built on sonner, skinned with haat tokens.
 *
 * Mounted once near the root (added to surface layouts in P1.C059). Toasts
 * slide in from top-right (300ms) and auto-dismiss after 4s per Design
 * System v2 §13.
 *
 * Usage: import { toast } from "@/components/ui/Toaster" and call
 *   toast.success("Your listing is live on haat")
 */

import { Toaster as SonnerToaster } from "sonner";

export { toast } from "sonner";

export function Toaster() {
  return (
    <SonnerToaster
      position="top-right"
      duration={4000}
      gap={12}
      toastOptions={{
        classNames: {
          toast: "bg-paper border border-mist rounded-card text-ink font-sans shadow-lg",
          title: "text-body-sm font-medium text-ink",
          description: "text-caption text-stone",
          success: "border-sage/40",
          error: "border-brick/40",
          warning: "border-amber/40",
          actionButton: "bg-ink text-paper rounded-button",
          cancelButton: "bg-bone-d text-ink rounded-button",
        },
      }}
    />
  );
}
