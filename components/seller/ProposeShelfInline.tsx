"use client";

/**
 * <ProposeShelfInline /> — "the shelf I need isn't here".
 *
 * Lives inside the listing editor's category block, which is already one
 * big <form>. Nested forms are invalid HTML, so this calls the Server
 * Action imperatively via useTransition rather than rendering its own form.
 *
 * Sending a proposal never blocks the listing: the seller publishes with no
 * shelf, and admin approval backfills it.
 */

import { useState, useTransition } from "react";
import { FieldHint } from "@/components/ui/FieldError";
import { Label } from "@/components/ui/Label";
import { proposeSubcategory } from "@/lib/categories/proposal-actions";
import { slugifyLabel } from "@/lib/categories/proposal-schemas";

export function ProposeShelfInline({
  productId,
  categorySlug,
}: {
  productId: string;
  categorySlug: string;
}) {
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  function submit() {
    const fd = new FormData();
    fd.set("productId", productId);
    fd.set("categorySlug", categorySlug);
    fd.set("label", label);
    fd.set("note", note);
    startTransition(async () => {
      const res = await proposeSubcategory(undefined, fd);
      setResult({
        ok: res.ok,
        message:
          res.message ??
          res.fieldErrors?.label ??
          res.fieldErrors?.categorySlug ??
          "Couldn't send that.",
      });
    });
  }

  if (result?.ok) {
    return (
      <div className="border-sage/40 bg-sage/5 rounded-xs mt-3 border p-4">
        <p className="text-body-sm text-ink">{result.message}</p>
      </div>
    );
  }

  return (
    <div className="border-mist bg-bone-d/30 rounded-xs mt-3 border p-4">
      <Label htmlFor="proposedShelf" required>
        Name the shelf you need
      </Label>
      <input
        id="proposedShelf"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        maxLength={60}
        placeholder="e.g. Kurtas, Lehengas, Brass lamps"
        className="border-mist bg-paper text-body text-ink h-11 w-full rounded-xs border px-3"
      />
      <div className="mt-3">
        <Label htmlFor="proposedShelfNote">Why it doesn't fit an existing shelf (optional)</Label>
        <input
          id="proposedShelfNote"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          placeholder="Helps us decide faster"
          className="border-mist bg-paper text-body text-ink h-11 w-full rounded-xs border px-3"
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={isPending || slugifyLabel(label).length < 2}
          className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 rounded-xs px-4 py-2 text-body-sm font-medium transition-colors"
        >
          {isPending ? "Sending…" : "Send for review"}
        </button>
        {result && !result.ok && (
          <p role="alert" className="text-body-sm text-madder">
            {result.message}
          </p>
        )}
      </div>

      <FieldHint>
        Publish as normal — this doesn't hold your listing up. Once we approve the shelf, your piece
        is filed under it and buyers can filter by it.
      </FieldHint>
    </div>
  );
}
