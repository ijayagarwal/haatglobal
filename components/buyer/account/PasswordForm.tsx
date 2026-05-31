"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { changePassword } from "@/lib/account/security-actions";

/**
 * Change-password form. Single-field (Supabase handles the rest of the
 * auth flow). After a successful change we wipe the field, no redirect —
 * the buyer stays signed in via the same session (Supabase re-issues
 * tokens internally).
 */
export function PasswordForm() {
  const [password, setPassword] = useState("");
  const [isPending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    startTransition(async () => {
      const result = await changePassword({ password });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Password updated.");
      setPassword("");
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="new-password" className="text-label text-stone uppercase tracking-[1.5px]">
          New password
        </label>
        <input
          id="new-password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
          className="border-mist bg-paper text-body h-11 w-full rounded-xs border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
        />
        <p className="text-caption text-stone">At least 8 characters.</p>
      </div>
      <div>
        <Button type="submit" variant="primary-ink" size="md" disabled={isPending}>
          {isPending ? "Updating…" : "Update password"}
        </Button>
      </div>
    </form>
  );
}
