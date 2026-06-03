"use client";

import { useActionState } from "react";
import { updateCollection } from "@/lib/admin/collection-actions";

type Defaults = {
  collectionId: string;
  nameEn: string;
  slug: string;
  kicker: string | null;
  introEn: string | null;
  heroImageUrl: string | null;
  heroOverlayTint: string | null;
  position: number;
};

const initial = { ok: false } as const;

export function CollectionDetailForm({ defaults }: { defaults: Defaults }) {
  const [state, formAction, pending] = useActionState(updateCollection, initial);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="collectionId" value={defaults.collectionId} />

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">Name</span>
        <input
          type="text"
          name="nameEn"
          required
          minLength={2}
          maxLength={120}
          defaultValue={defaults.nameEn}
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">Slug</span>
        <input
          type="text"
          name="slug"
          required
          minLength={2}
          maxLength={120}
          defaultValue={defaults.slug}
          className="border-mist bg-paper focus:border-ink text-body-sm font-mono w-full rounded-card border px-3 py-2 outline-none"
        />
        <span className="text-caption text-stone mt-1 block">
          URL: /collections/{defaults.slug}
        </span>
      </label>

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">Kicker</span>
        <input
          type="text"
          name="kicker"
          maxLength={120}
          defaultValue={defaults.kicker ?? ""}
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Editorial intro
        </span>
        <textarea
          name="introEn"
          rows={6}
          maxLength={8000}
          placeholder="One short paragraph that frames the collection. Why these pieces, who they're for, what occasion."
          defaultValue={defaults.introEn ?? ""}
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
        <span className="text-caption text-stone mt-1 block">
          Plain text for now. Line breaks render as paragraphs on the collection page.
        </span>
      </label>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            Hero image URL
          </span>
          <input
            type="url"
            name="heroImageUrl"
            defaultValue={defaults.heroImageUrl ?? ""}
            placeholder="https://…"
            className="border-mist bg-paper focus:border-ink text-body-sm font-mono w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>
        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            Hero tint (fallback)
          </span>
          <input
            type="text"
            name="heroOverlayTint"
            defaultValue={defaults.heroOverlayTint ?? ""}
            placeholder="#A88B5C or var(--color-bone-d)"
            className="border-mist bg-paper focus:border-ink text-body-sm font-mono w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>
      </div>

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Position
        </span>
        <input
          type="number"
          name="position"
          min={0}
          max={9999}
          defaultValue={defaults.position}
          className="border-mist bg-paper focus:border-ink text-body-sm tabular-nums w-32 rounded-card border px-3 py-2 outline-none"
        />
        <span className="text-caption text-stone mt-1 block">
          Lower numbers appear first on /collections.
        </span>
      </label>

      {state.message && (
        <p className={`text-body-sm ${state.ok ? "text-sage" : "text-madder"}`}>{state.message}</p>
      )}

      <div>
        <button
          type="submit"
          disabled={pending}
          className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper disabled:opacity-50 rounded-card border bg-paper px-4 py-2 font-medium transition-colors"
        >
          {pending ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
