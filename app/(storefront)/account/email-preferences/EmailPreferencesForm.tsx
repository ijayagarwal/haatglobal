"use client";

import { useActionState, useState } from "react";
import { type EmailPrefsState, saveEmailPreferences } from "@/lib/buyer/email-preferences";

type Prefs = {
  marketingOptIn: boolean;
  priceDropOptIn: boolean;
  backInStockOptIn: boolean;
};

const ROWS: Array<{
  key: keyof Prefs;
  title: string;
  body: string;
}> = [
  {
    key: "marketingOptIn",
    title: "The haat journal",
    body: "Weekly editorial digest — a collection, a few products, one maker's story. Once a week, max.",
  },
  {
    key: "priceDropOptIn",
    title: "Wishlist price drops",
    body: "When a seller lowers the price on a product you've wishlisted, we send a single email.",
  },
  {
    key: "backInStockOptIn",
    title: "Back-in-stock alerts",
    body: "When you click 'Notify me' on a sold-out variant, we mail you the moment it returns.",
  },
];

export function EmailPreferencesForm({ initial }: { initial: Prefs }) {
  const [state, action, pending] = useActionState<EmailPrefsState | undefined, FormData>(
    saveEmailPreferences,
    undefined,
  );
  const [prefs, setPrefs] = useState<Prefs>(initial);

  return (
    <form action={action} className="flex flex-col gap-5">
      {ROWS.map((row) => (
        <label
          key={row.key}
          className="border-mist bg-paper hover:border-ink/40 flex cursor-pointer items-start gap-4 rounded-card border p-5 transition-colors"
        >
          <input type="hidden" name={row.key} value={prefs[row.key] ? "true" : "false"} />
          <input
            type="checkbox"
            checked={prefs[row.key]}
            onChange={(e) => setPrefs((prev) => ({ ...prev, [row.key]: e.target.checked }))}
            className="border-mist mt-1 h-5 w-5 cursor-pointer rounded border"
          />
          <div>
            <p className="font-serif text-h4">{row.title}</p>
            <p className="text-body-sm text-stone mt-1">{row.body}</p>
          </div>
        </label>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="bg-ink text-paper text-body-sm hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center rounded-card px-6 py-3 font-medium transition-colors"
        >
          {pending ? "Saving…" : "Save preferences"}
        </button>
        {state?.message && (
          <p
            className={`text-body-sm ${state.ok ? "text-sage" : "text-madder"}`}
            role={state.ok ? "status" : "alert"}
          >
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
