"use client";

/**
 * Workshop videos — upload, caption, remove.
 *
 * The upload is a two-step dance and it has to be: a serverless request body
 * caps out around 4.5 MB, and a clip of a loom running is comfortably past
 * that. So the server mints a signed URL, the browser PUTs the bytes straight
 * to Supabase Storage, and only the resulting path travels back through a
 * Server Action. Photos can afford the simpler path because they are
 * compressed in the browser first; video cannot be.
 *
 * Progress is real (XHR upload events), not a spinner pretending — on a slow
 * Indian mobile connection a 60 MB upload is minutes, and a spinner with no
 * number is indistinguishable from a hang.
 */

import { Trash, VideoCamera } from "@phosphor-icons/react/dist/ssr";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import {
  attachStoryVideo,
  removeStoryVideo,
  type StoryPhotoActionState,
  startStoryVideoUpload,
} from "@/lib/seller/story-actions";
import { MAX_STORY_VIDEOS } from "@/lib/seller/story-limits";

const initial: StoryPhotoActionState = { ok: false };

export type StoryVideoDisplay = {
  path: string;
  publicUrl: string;
  caption?: string;
};

export function StoryVideoUploader({ videos }: { videos: StoryVideoDisplay[] }) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();

  const atLimit = videos.length >= MAX_STORY_VIDEOS;

  async function handleFile(file: File) {
    setMessage(null);
    setProgress(0);
    try {
      const ticket = await startStoryVideoUpload({ mediaType: file.type, bytes: file.size });
      if (!ticket.ok) {
        setMessage(ticket.message);
        setProgress(null);
        return;
      }

      // XHR rather than fetch purely for upload progress events, which fetch
      // still cannot report.
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", ticket.signedUrl);
        xhr.setRequestHeader("content-type", file.type);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300
            ? resolve()
            : reject(new Error(`Storage rejected the upload (HTTP ${xhr.status}).`));
        xhr.onerror = () => reject(new Error("Network dropped during the upload."));
        xhr.send(file);
      });

      const durationSec = await readVideoDuration(file);
      const fd = new FormData();
      fd.set("path", ticket.path);
      if (durationSec) fd.set("durationSec", String(durationSec));

      startTransition(async () => {
        const next = await attachStoryVideo(initial, fd);
        if (!next.ok) setMessage(next.message ?? "Couldn't save the video.");
        setProgress(null);
      });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Upload failed.");
      setProgress(null);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function handleRemove(path: string) {
    const fd = new FormData();
    fd.set("path", path);
    startTransition(async () => {
      const next = await removeStoryVideo(initial, fd);
      if (!next.ok) setMessage(next.message ?? "Couldn't remove that video.");
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {videos.length > 0 && (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {videos.map((v) => (
            <li key={v.path} className="border-mist rounded-card relative overflow-hidden border">
              {/* No autoplay: these are the seller's own clips on their own
                  editor, and a grid of six videos all starting at once is
                  hostile on any connection. */}
              <video
                src={v.publicUrl}
                controls
                preload="metadata"
                className="bg-bone-d aspect-video w-full object-cover"
              >
                <track kind="captions" />
              </video>
              <button
                type="button"
                onClick={() => handleRemove(v.path)}
                disabled={pending}
                aria-label="Remove this video"
                className="bg-paper/90 text-ink hover:bg-paper absolute end-2 top-2 rounded-full p-1.5 shadow-sm transition-colors disabled:opacity-50"
              >
                <Trash size={14} weight="bold" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {progress !== null && (
        <div>
          <div className="bg-mist h-1 overflow-hidden rounded-full">
            <div
              className="bg-sage h-full transition-all"
              style={{ width: `${progress}%` }}
              aria-hidden
            />
          </div>
          <p className="text-caption text-stone mt-1" role="status">
            {progress < 100 ? `Uploading — ${progress}%` : "Processing…"}
          </p>
        </div>
      )}

      <div>
        <input
          ref={fileRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime"
          className="sr-only"
          id="story-video-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
          }}
        />
        <Button
          type="button"
          variant="secondary"
          disabled={atLimit || pending || progress !== null}
          onClick={() => fileRef.current?.click()}
        >
          <VideoCamera size={16} weight="light" className="me-2" aria-hidden />
          {atLimit ? `Limit reached (${MAX_STORY_VIDEOS})` : "Add a video"}
        </Button>
        <p className="text-caption text-stone mt-2">
          Up to {MAX_STORY_VIDEOS} clips, 200 MB each. MP4, WebM, or MOV. Short and steady beats
          long and polished — buyers want to see the work happening.
        </p>
      </div>

      {message && (
        <p role="alert" className="text-caption text-madder">
          {message}
        </p>
      )}
    </div>
  );
}

/**
 * Duration read from the local file, before upload, so there is no second
 * network round-trip and it works before the CDN has the object. Resolves
 * undefined rather than rejecting — a missing duration is cosmetic and must
 * never fail an upload that otherwise worked.
 */
function readVideoDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement("video");
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      resolve(Number.isFinite(el.duration) ? el.duration : undefined);
      URL.revokeObjectURL(url);
    };
    el.onerror = () => {
      resolve(undefined);
      URL.revokeObjectURL(url);
    };
    el.src = url;
  });
}
