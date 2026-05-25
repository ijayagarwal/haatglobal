"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { signOut } from "@/lib/auth/actions";

export function SignOutButton({ className }: { className?: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="secondary"
      className={className}
      isLoading={pending}
      onClick={() =>
        startTransition(async () => {
          await signOut();
        })
      }
    >
      Sign out
    </Button>
  );
}
