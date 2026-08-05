"use client";

/**
 * <PhotoUploader /> — the seller's photo pipeline (P2.C056-060).
 *
 * Three-step flow per file:
 *   1) Client validates type + size + count locally and asks the server
 *      for a signed upload URL.
 *   2) Client PUTs the file directly to Supabase Storage at that URL —
 *      the bytes never traverse our Server Action body limit.
 *   3) On 200 response, client tells the server to record the row.
 *
 * Up to 10 photos, JPEG / PNG / WebP, 8 MB each (Spec §15.2 + plan
 * P2.C056). First photo is the hero; reorder via drag with dnd-kit.
 * No client-side image enhancement — photos store as the seller shot
 * them (image AI deferred to P1.5 per user direction).
 */

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Camera, Trash, UploadSimple } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { compressImage } from "@/lib/image/compress";
import { normalizeImageUrl } from "@/lib/seller/image-url";
import {
  addProductPhotoByUrl,
  recordProductPhoto,
  removeProductPhotoAction,
  reorderProductPhotos,
  requestProductPhotoUpload,
} from "@/lib/seller/product-actions";

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_PHOTOS = 10;

export type ProductPhoto = {
  id: string;
  path: string;
  publicUrl: string;
  alt?: string;
};

export function PhotoUploader({
  productId,
  initialPhotos,
  continueHref,
  backHref,
  backLabel = "← Back",
}: {
  productId: string;
  initialPhotos: ProductPhoto[];
  /**
   * When set, the uploader renders its own Back/Continue nav row whose
   * Continue button enables live off the in-memory photo count. The Quick
   * flow's photos step passes this so the seller doesn't have to refresh
   * to leave a disabled "Add at least one photo" state after uploading.
   */
  continueHref?: string;
  backHref?: string;
  backLabel?: string;
}) {
  const [photos, setPhotos] = useState<ProductPhoto[]>(initialPhotos);
  const [dropping, setDropping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Pasted-link path — independent of the file pipeline's `busy`.
  const [urlDraft, setUrlDraft] = useState("");
  const [addingUrl, setAddingUrl] = useState(false);
  const [, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function pickFiles() {
    inputRef.current?.click();
  }

  async function handleFiles(rawFiles: FileList | File[] | null) {
    if (!rawFiles) return;
    const files = Array.from(rawFiles);
    setError(null);

    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) {
      setError(`Up to ${MAX_PHOTOS} photos — remove one first.`);
      return;
    }
    const accepted = files.slice(0, room).filter((f) => {
      if (!ALLOWED_MIME.has(f.type)) {
        setError("Use JPEG, PNG, or WebP.");
        return false;
      }
      if (f.size > MAX_BYTES) {
        setError(`${f.name} is over the 8 MB limit.`);
        return false;
      }
      return true;
    });
    if (accepted.length === 0) return;

    setBusy(true);
    for (const file of accepted) {
      try {
        // Downscale + compress in the browser before upload — keeps stored
        // photos web-sized (relieves the storage/transform account limits)
        // and uploads fast. Falls back to the original if it can't help.
        const optimised = await compressImage(file);
        await uploadOne(optimised);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload failed.");
        break;
      }
    }
    setBusy(false);
  }

  async function uploadOne(file: File) {
    const ticket = await requestProductPhotoUpload({
      productId,
      fileName: file.name,
      mediaType: file.type,
      fileSizeBytes: file.size,
    });
    if (!ticket.ok) throw new Error(ticket.message);

    // Direct upload to Supabase Storage — bypasses our Server Action body.
    const put = await fetch(ticket.signedUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });
    if (!put.ok) {
      throw new Error(`Storage rejected the upload (HTTP ${put.status}).`);
    }

    const recorded = await recordProductPhoto({
      productId,
      path: ticket.path,
      mediaType: file.type as "image/jpeg" | "image/png" | "image/webp",
      bytes: file.size,
    });
    if (!recorded.ok) throw new Error(recorded.message);

    setPhotos((prev) => [
      ...prev,
      { id: recorded.mediaId, path: ticket.path, publicUrl: ticket.publicUrl },
    ]);
  }

  async function addByUrl() {
    const raw = urlDraft.trim();
    if (raw.length === 0) return;
    setError(null);

    // Validate in the browser first so an obvious mistake (http://, a private
    // host) is corrected without a round-trip. The action re-validates —
    // this is convenience, not the gate.
    const local = normalizeImageUrl(raw);
    if (!local.ok) {
      setError(local.message);
      return;
    }
    if (photos.length >= MAX_PHOTOS) {
      setError(`Up to ${MAX_PHOTOS} photos — remove one first.`);
      return;
    }

    setAddingUrl(true);
    try {
      const res = await addProductPhotoByUrl({ productId, url: local.url });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setPhotos((prev) => [
        ...prev,
        { id: res.mediaId, path: res.path ?? res.mediaId, publicUrl: res.publicUrl },
      ]);
      setUrlDraft("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't add that image.");
    } finally {
      setAddingUrl(false);
    }
  }

  function removePhoto(path: string) {
    startTransition(async () => {
      const res = await removeProductPhotoAction({ productId, path });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setPhotos((prev) => prev.filter((p) => p.path !== path));
    });
  }

  async function persistOrder(nextPhotos: ProductPhoto[]) {
    const res = await reorderProductPhotos({
      productId,
      paths: nextPhotos.map((p) => p.path),
    });
    if (!res.ok) {
      setError(res.message);
      // The server is the source of truth — for a graceful recovery, the
      // page can re-fetch; for the skeleton we just surface the error.
    }
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = photos.findIndex((p) => p.path === active.id);
    const newIndex = photos.findIndex((p) => p.path === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(photos, oldIndex, newIndex);
    setPhotos(next);
    startTransition(() => {
      void persistOrder(next);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {photos.length > 0 && (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={photos.map((p) => p.path)} strategy={rectSortingStrategy}>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {photos.map((p, i) => (
                <PhotoTile
                  key={p.path}
                  photo={p}
                  isHero={i === 0}
                  onRemove={() => removePhoto(p.path)}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      {/* biome-ignore lint/a11y/useSemanticElements: dropzone needs drag events + a child file input — a <button> would nest invalid HTML */}
      <div
        role="button"
        tabIndex={0}
        onClick={pickFiles}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            pickFiles();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDropping(true);
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDropping(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={`border-mist hover:border-stone bg-paper rounded-card flex cursor-pointer flex-col items-center justify-center border border-dashed px-6 py-10 text-center transition-colors ${
          dropping ? "border-ink bg-bone-d" : ""
        }`}
        aria-label="Add photos"
      >
        <UploadSimple size={28} weight="light" className="text-stone mb-3" />
        <p className="text-body text-ink">Drop photos here, or click to choose</p>
        <p className="text-caption text-stone mt-1">
          JPEG, PNG, WebP · up to {MAX_PHOTOS} photos · 8 MB each
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="sr-only"
          onChange={(e) => {
            const files = e.target.files;
            void handleFiles(files);
            e.target.value = "";
          }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button type="button" variant="secondary" onClick={pickFiles} isLoading={busy}>
            <UploadSimple size={18} weight="regular" />
            Choose files
          </Button>
          <CameraButton onFiles={(files) => void handleFiles(files)} />
        </div>
        <p className="text-caption text-stone">
          {photos.length}/{MAX_PHOTOS} · first photo is your hero
        </p>
      </div>

      {/*
       * Link path — for sellers whose catalogue already lives on their own
       * site or a CDN and who'd rather not re-upload every file. Optional:
       * the file pipeline above is unchanged and still the default.
       */}
      <div className="border-mist rounded-card border border-dashed p-4">
        <label htmlFor="externalImageUrl" className="text-body-sm text-ink block font-medium">
          Or paste an image link
        </label>
        <p className="text-caption text-stone mt-0.5 mb-2">
          Already hosted somewhere? Paste the direct https:// link to the image.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            id="externalImageUrl"
            type="url"
            inputMode="url"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter shouldn't submit the surrounding listing form.
              if (e.key === "Enter") {
                e.preventDefault();
                void addByUrl();
              }
            }}
            placeholder="https://your-site.com/photos/piece.jpg"
            className="border-mist bg-paper focus:border-ink text-body-sm h-11 min-w-0 flex-1 rounded-xs border px-3 outline-none"
          />
          <Button
            type="button"
            variant="secondary"
            onClick={() => void addByUrl()}
            isLoading={addingUrl}
            disabled={urlDraft.trim().length === 0}
          >
            Add image
          </Button>
        </div>
        <p className="text-caption text-stone mt-2">
          The image stays on your host — if that link stops working, the photo disappears from your
          listing. Uploading is safer when you have the file.
        </p>
      </div>

      {error && (
        <p role="alert" className="text-caption text-brick">
          {error}
        </p>
      )}

      {continueHref && (
        <div className="mt-6 flex items-center justify-between">
          {backHref ? (
            <Link
              href={backHref}
              className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
            >
              {backLabel}
            </Link>
          ) : (
            <span />
          )}
          <Button asChild size="lg" disabled={photos.length === 0}>
            {photos.length > 0 ? (
              <Link href={continueHref}>Continue</Link>
            ) : (
              <span aria-disabled>Add at least one photo</span>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}

function CameraButton({ onFiles }: { onFiles: (files: FileList | null) => void }) {
  const ref = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => ref.current?.click()}>
        <Camera size={18} weight="regular" />
        Camera
      </Button>
      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </>
  );
}

function PhotoTile({
  photo,
  isHero,
  onRemove,
}: {
  photo: ProductPhoto;
  isHero: boolean;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: photo.path,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`border-mist bg-paper relative aspect-[4/5] cursor-grab overflow-hidden rounded-card border touch-none ${
        isDragging ? "border-ink shadow-lg z-10" : ""
      }`}
    >
      {/* biome-ignore lint/performance/noImgElement: Supabase Storage public URL, Next/Image needs remote pattern wiring (P6) */}
      <img
        src={photo.publicUrl}
        alt={photo.alt ?? ""}
        className="h-full w-full object-cover"
        loading="lazy"
        draggable={false}
      />
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onRemove}
        className="bg-paper/95 text-ink border-mist absolute end-2 top-2 inline-flex items-center justify-center rounded-pill border p-1.5 transition-colors hover:text-brick"
        aria-label="Remove photo"
      >
        <Trash size={14} weight="regular" />
      </button>
      {isHero && (
        <span className="bg-ink text-paper text-caption absolute bottom-2 start-2 rounded-pill px-2 py-0.5 uppercase tracking-[1px]">
          Hero
        </span>
      )}
    </li>
  );
}
