"use client";

import { useActionState } from "react";
import { createCollection } from "@/lib/admin/collection-actions";

const initial = { ok: false } as const;

export function NewCollectionForm() {
  const [state, formAction, pending] = useActionState(createCollection, initial);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">Name</span>
        <input
          type="text"
          name="nameEn"
          required
          minLength={2}
          maxLength={120}
          placeholder="Diwali Edit 2026"
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>
      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Kicker (optional)
        </span>
        <input
          type="text"
          name="kicker"
          maxLength={120}
          placeholder="Festive · Limited"
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
        <span className="text-caption text-stone mt-1 block">
          Small uppercase label that sits above the collection name on the card.
        </span>
      </label>
      {!state.ok && state.message && <p className="text-body-sm text-madder">{state.message}</p>}
      <div>
        <button
          type="submit"
          disabled={pending}
          className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper disabled:opacity-50 rounded-card border bg-paper px-4 py-2 font-medium transition-colors"
        >
          {pending ? "Creating…" : "Create draft"}
        </button>
      </div>
    </form>
  );
}
