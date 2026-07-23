"use client";

/**
 * Workshop photos — a small grid of thumbnails with an upload button and a
 * remove control per photo. No drag-reorder at MVP (P6 polish); order is
 * insertion order, first photo serves as the hero on the public page.
 *
 * Uploads happen one file at a time via a Server Action. We avoid optimistic
 * UI here on purpose — image uploads can take a beat and rolling back a
 * failed upload mid-render is messier than just showing the spinner. The
 * server action's revalidatePath refreshes the parent server component.
 */

import { Trash } from "@phosphor-icons/react/dist/ssr";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { compressImage } from "@/lib/image/compress";
import {
  addStoryPhoto,
  removeStoryPhoto,
  type StoryPhotoActionState,
} from "@/lib/seller/story-actions";

const initial: StoryPhotoActionState = { ok: false };

export type StoryPhotoDisplay = {
  path: string;
  publicUrl: string;
};

export function StoryPhotoUploader({
  photos,
  maxPhotos = 8,
}: {
  photos: StoryPhotoDisplay[];
  maxPhotos?: number;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [state, setState] = useState<StoryPhotoActionState>(initial);
  const [pending, startTransition] = useTransition();

  function handleFile(file: File) {
    startTransition(async () => {
      // Compress in the browser first — smaller stored photos + keeps the
      // upload under the Server Action body limit.
      const optimised = await compressImage(file);
      const fd = new FormData();
      fd.append("photo", optimised);
      const next = await addStoryPhoto(initial, fd);
      setState(next);
    });
  }

  function handleRemove(path: string) {
    const fd = new FormData();
    fd.set("path", path);
    startTransition(async () => {
      const next = await removeStoryPhoto(initial, fd);
      setState(next);
    });
  }

  const atLimit = photos.length >= maxPhotos;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {photos.map((p, i) => (
          <figure
            key={p.path}
            className="border-mist bg-paper relative aspect-[4/5] overflow-hidden rounded-card border"
          >
            {/* biome-ignore lint/performance/noImgElement: Supabase Storage public URL, Next/Image needs remote pattern wiring (P6) */}
            <img
              src={p.publicUrl}
              alt=""
              className="h-full w-full object-cover"
              loading={i === 0 ? "eager" : "lazy"}
            />
            <button
              type="button"
              onClick={() => handleRemove(p.path)}
              disabled={pending}
              className="bg-paper/95 text-ink border-mist absolute end-2 top-2 inline-flex items-center justify-center rounded-pill border p-1.5 transition-colors hover:text-brick disabled:opacity-50"
              aria-label="Remove photo"
            >
              <Trash size={16} weight="regular" />
            </button>
            {i === 0 && (
              <span className="bg-ink text-paper text-caption absolute bottom-2 start-2 rounded-pill px-2 py-0.5 uppercase tracking-[1px]">
                Hero
              </span>
            )}
          </figure>
        ))}
      </div>

      <div className="flex items-center gap-3">
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
            // Reset the input so the same file name can be chosen again
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="secondary"
          isLoading={pending}
          disabled={atLimit}
          onClick={() => fileRef.current?.click()}
        >
          {atLimit ? `Up to ${maxPhotos} photos` : "Upload photo"}
        </Button>
        {state.message && !state.ok && (
          <p role="alert" className="text-caption text-brick">
            {state.message}
          </p>
        )}
        <p className="text-caption text-stone ms-auto">
          JPG, PNG or WebP · up to 8 MB · {photos.length}/{maxPhotos}
        </p>
      </div>
    </div>
  );
}
