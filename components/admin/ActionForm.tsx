"use client";

/**
 * <ActionForm /> — every admin lever goes through this.
 *
 * Wraps a server action of shape (prev, formData) → { ok, message } with
 * useActionState so the admin gets an inline result next to the control and
 * a toast, instead of a silent redirect that leaves them guessing whether
 * anything happened. Optional `confirm` asks before irreversible actions
 * (paying money, releasing escrow). The submit button shows a pending label
 * and is disabled while the action runs, so a double-click can't fire twice.
 */

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { cn } from "@/lib/utils";

export type ActionState = { ok: boolean; message?: string } | null;

export function ActionForm<S extends ActionState>({
  action,
  children,
  className,
  confirm,
  showInline = true,
}: {
  action: (prev: S, form: FormData) => Promise<S>;
  children: React.ReactNode;
  className?: string;
  /** Confirmation prompt shown before submitting. */
  confirm?: string;
  showInline?: boolean;
}) {
  const [state, formAction] = useActionState<S, FormData>(action, null as Awaited<S>);

  useEffect(() => {
    if (!state?.message) return;
    if (state.ok) toast.success(state.message);
    else toast.error(state.message);
  }, [state]);

  return (
    <form
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      {showInline && state?.message && (
        <p role="status" className={cn("text-caption mt-2", state.ok ? "text-sage" : "text-brick")}>
          {state.message}
        </p>
      )}
    </form>
  );
}

/** Submit button that reflects the parent form's pending state. */
export function SubmitButton({
  children,
  pendingLabel = "Working…",
  variant = "primary-ink",
  size = "sm",
  className,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  variant?: "primary-ink" | "secondary" | "ghost" | "primary-indigo";
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} size={size} disabled={pending} className={className}>
      {pending ? pendingLabel : children}
    </Button>
  );
}
