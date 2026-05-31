"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { signOutEverywhere } from "@/lib/account/security-actions";

/**
 * "Sign out everywhere" — confirms once, then invalidates every refresh
 * token Supabase has issued for this user (global scope). The action
 * redirects, but we still toast on the *current* tab so the buyer sees
 * confirmation before the redirect lands.
 */
export function SignOutEverywhereButton() {
  const [confirming, setConfirming] = useState(false);
  const [isPending, startTransition] = useTransition();

  function onClick() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    startTransition(async () => {
      try {
        toast.info("Signing you out everywhere…");
        await signOutEverywhere();
      } catch (err) {
        // signOutEverywhere redirects on success; reaching catch means
        // either the redirect threw a NEXT_REDIRECT (expected) or
        // something else failed.
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes("NEXT_REDIRECT")) {
          toast.error("Couldn't sign out everywhere right now.");
        }
      }
    });
  }

  if (!confirming) {
    return (
      <Button variant="secondary" size="md" onClick={onClick}>
        Sign out everywhere
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-body-sm text-ink">Sign out of every device you've used haat on?</p>
      <Button variant="primary-ink" size="md" onClick={onClick} disabled={isPending}>
        {isPending ? "Signing out…" : "Yes, sign out everywhere"}
      </Button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
      >
        Cancel
      </button>
    </div>
  );
}
