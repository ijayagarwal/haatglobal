"use client";

/**
 * Profile-settings form — name, locale, marketing opt-in. Country +
 * currency live in cookies and are managed by the nav pickers, not by
 * this form (the read-only summary at the bottom shows what the cookies
 * say so the buyer can see them in one place).
 */

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { updateProfileSettings } from "@/lib/account/settings-actions";

export function SettingsForm({
  initial,
}: {
  initial: { name: string; locale: "en"; marketingOptIn: boolean };
}) {
  const [name, setName] = useState(initial.name);
  const [marketingOptIn, setMarketingOptIn] = useState(initial.marketingOptIn);
  const [isPending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    startTransition(async () => {
      const result = await updateProfileSettings({
        name,
        locale: "en",
        marketingOptIn,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Saved.");
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6">
      <Field id="name" label="Name">
        <input
          id="name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoComplete="name"
          className="border-mist bg-paper text-body h-11 w-full rounded-xs border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
        />
      </Field>

      <Field id="locale" label="Language">
        <select
          id="locale"
          value="en"
          disabled
          className="border-mist bg-paper text-body text-stone h-11 w-full cursor-not-allowed rounded-xs border px-3"
        >
          <option value="en">English</option>
        </select>
        <p className="text-caption text-stone mt-1">
          Hindi arrives in Phase 1.5; Arabic, French, German, Spanish in Phase 2.
        </p>
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-label text-stone uppercase tracking-[1.5px]">Communication</legend>
        <label className="text-body-sm text-ink hover:text-madder mt-2 inline-flex cursor-pointer items-start gap-2">
          <input
            type="checkbox"
            checked={marketingOptIn}
            onChange={(e) => setMarketingOptIn(e.target.checked)}
            className="border-mist accent-ink mt-0.5 h-4 w-4 rounded-xs border"
          />
          <span>
            Send me the weekly "From the haat" newsletter — collections, new arrivals, artisan
            features. Unsubscribe any time.
          </span>
        </label>
      </fieldset>

      <div className="border-mist border-t pt-4">
        <Button type="submit" variant="primary-ink" size="md" disabled={isPending}>
          {isPending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-label text-stone uppercase tracking-[1.5px]">
        {label}
      </label>
      {children}
    </div>
  );
}
