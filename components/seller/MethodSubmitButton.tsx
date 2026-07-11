"use client";

/**
 * Submit button for the method-choice cards. useFormStatus gives it a
 * pending state so a double-click can't fire the Server Action twice —
 * each submission inserts a draft row, and rage-clicking used to leave
 * dozens of "Untitled draft" orphans.
 *
 * These actions create a draft then redirect to a fresh page, which used
 * to feel like a dead click. Alongside the button spinner, it fires the
 * route-progress bar so the whole platform's top-bar feedback shows during
 * the (sometimes multi-second) draft-create + navigation.
 */

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/Button";
import { signalNavStart } from "@/lib/nav/progress";

export function MethodSubmitButton({
  label,
  variant = "secondary",
}: {
  label: string;
  variant?: "primary-ink" | "secondary";
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant={variant}
      size="md"
      isLoading={pending}
      onClick={() => signalNavStart()}
    >
      {label}
    </Button>
  );
}
