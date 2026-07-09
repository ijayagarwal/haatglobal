"use client";

/**
 * Submit button for the method-choice cards. useFormStatus gives it a
 * pending state so a double-click can't fire the Server Action twice —
 * each submission inserts a draft row, and rage-clicking used to leave
 * dozens of "Untitled draft" orphans.
 */

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/Button";

export function MethodSubmitButton({
  label,
  variant = "secondary",
}: {
  label: string;
  variant?: "primary-ink" | "secondary";
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} size="md" isLoading={pending}>
      {label}
    </Button>
  );
}
