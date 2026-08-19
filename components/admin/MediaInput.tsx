"use client";

/**
 * <MediaInput /> — pick a file OR paste a link, into one field.
 *
 * The form only ever submits a URL. Uploading writes the file to the
 * site-media bucket and drops the resulting public URL into the same hidden
 * input a pasted link fills, so nothing downstream — validation, the DB
 * column, the renderer — has to know which route the admin took.
 *
 * Upload happens on file-pick rather than on form submit. Waiting until
 * submit means a 40 MB clip uploads inside the action's request, which is
 * both slow and the kind of thing that dies on a body-size limit.
 */

import { CheckCircle, LinkSimple, UploadSimple, X } from "@phosphor-icons/react";
import { useId, useRef, useState } from "react";
import { createSiteMediaTicket } from "@/lib/home/admin-actions";

const FIELD =
  "border-mist bg-paper focus:border-ink text-body-sm h-11 w-full rounded-xs border px-3 outline-none";

export function MediaInput({
  name,
  folder,
  accept,
  label,
  hint,
  required = false,
  error,
  onKindDetected,
  dimensionFields,
}: {
  /** Form field name — receives the final URL either way. */
  name: string;
  /** Bucket folder, e.g. "hero" or "recognition". */
  folder: string;
  accept: string;
  label: string;
  hint?: string;
  required?: boolean;
  error?: string;
  /** Fires when an upload reveals whether the file was an image or a video. */
  onKindDetected?: (kind: "image" | "video") => void;
  /**
   * When set, the intrinsic pixel size of a picked image is submitted under
   * these field names. The hero needs it to size its frame to the artwork
   * instead of cropping the artwork to fit a frame.
   */
  dimensionFields?: { width: string; height: string };
}) {
  const fieldId = useId();
  const [mode, setMode] = useState<"upload" | "link">("upload");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setUploadError(null);
    try {
      // 1) Ask the server for a signed URL (small request).
      const ticket = await createSiteMediaTicket({
        folder,
        mediaType: file.type,
        bytes: file.size,
      });
      if (!ticket.ok) {
        setUploadError(ticket.message);
        setUploadedName(null);
        return;
      }

      // 2) PUT the bytes straight to Supabase. This is the whole reason for
      //    the ticket dance — a serverless request body caps out around
      //    4.5 MB, so a hero clip can never travel through the action.
      const put = await fetch(ticket.signedUrl, {
        method: "PUT",
        headers: { "content-type": file.type },
        body: file,
      });
      if (!put.ok) {
        setUploadError(`Storage rejected the upload (HTTP ${put.status}).`);
        setUploadedName(null);
        return;
      }

      // 3) The form submits the public URL, exactly as a pasted link would.
      setValue(ticket.publicUrl);
      setUploadedName(file.name);
      onKindDetected?.(ticket.kind);
      // Measured from the local File, not the uploaded URL — no second
      // network round-trip, and it works before the CDN has the object.
      setDims(ticket.kind === "image" ? await readImageSize(file) : null);
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
      // Clear the picker so re-choosing the same file fires onChange again.
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function clear() {
    setValue("");
    setUploadedName(null);
    setUploadError(null);
    setDims(null);
  }

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-label text-stone uppercase tracking-[1.5px]">
          {label}
          {required && " *"}
        </span>
        {/* Two ways in, one field out. A real fieldset rather than
            role="group": these are form controls, so the semantic element is
            both correct and what screen readers already understand. */}
        <fieldset className="flex min-w-0 gap-1 border-0 p-0">
          <legend className="sr-only">{`${label} source`}</legend>
          <ModeTab active={mode === "upload"} onClick={() => setMode("upload")} icon="upload">
            Upload
          </ModeTab>
          <ModeTab active={mode === "link"} onClick={() => setMode("link")} icon="link">
            Paste link
          </ModeTab>
        </fieldset>
      </div>

      {/* The only things the form actually submits. */}
      <input type="hidden" name={name} value={value} />
      {dimensionFields && (
        <>
          <input type="hidden" name={dimensionFields.width} value={dims?.w ?? ""} />
          <input type="hidden" name={dimensionFields.height} value={dims?.h ?? ""} />
        </>
      )}

      {mode === "upload" ? (
        <div>
          <label
            htmlFor={fieldId}
            className="border-mist hover:border-stone flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xs border border-dashed px-4 py-6 text-center transition-colors"
          >
            <UploadSimple size={22} weight="light" className="text-stone" aria-hidden />
            <span className="text-body-sm text-ink">
              {busy ? "Uploading…" : uploadedName ? "Choose a different file" : "Choose a file"}
            </span>
            <span className="text-caption text-stone">Up to 50 MB</span>
            <input
              ref={fileRef}
              id={fieldId}
              type="file"
              accept={accept}
              className="sr-only"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
          </label>
          {uploadError && (
            <p role="alert" className="text-caption text-madder mt-1">
              {uploadError}
            </p>
          )}
        </div>
      ) : (
        <input
          type="url"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="https://…  or  /recognition/logo.svg"
          className={FIELD}
        />
      )}

      {value && (
        <p className="border-sage/40 bg-sage/5 rounded-xs mt-2 flex items-center justify-between gap-2 border p-2">
          <span className="text-caption text-ink inline-flex min-w-0 items-center gap-1.5">
            <CheckCircle size={14} weight="fill" className="text-sage shrink-0" aria-hidden />
            <span className="truncate font-mono">{uploadedName ?? value}</span>
          </span>
          <button
            type="button"
            onClick={clear}
            aria-label="Remove this file"
            className="text-stone hover:text-ink shrink-0"
          >
            <X size={14} weight="bold" aria-hidden />
          </button>
        </p>
      )}

      {hint && <span className="text-caption text-stone mt-1 block">{hint}</span>}
      {error && <span className="text-caption text-madder mt-1 block">{error}</span>}
    </div>
  );
}

function ModeTab({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: "upload" | "link";
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={
        active
          ? "bg-ink text-paper inline-flex items-center gap-1 rounded-pill px-2.5 py-1 text-caption"
          : "text-stone hover:text-ink inline-flex items-center gap-1 rounded-pill px-2.5 py-1 text-caption transition-colors"
      }
    >
      {icon === "upload" ? (
        <UploadSimple size={12} weight="bold" aria-hidden />
      ) : (
        <LinkSimple size={12} weight="bold" aria-hidden />
      )}
      {children}
    </button>
  );
}

/**
 * Intrinsic size of a picked image file.
 *
 * Resolves null rather than rejecting: a missing measurement only costs the
 * natural-frame optimisation, and must never block an upload that otherwise
 * succeeded.
 */
function readImageSize(file: File): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve(null);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}
