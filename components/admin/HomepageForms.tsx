"use client";

/**
 * Admin forms for the homepage hero slideshow + recognition strip.
 *
 * Both are add-only with pause/delete rather than edit-in-place: these are
 * small records, and a slideshow is easier to reason about as "the list of
 * slides that are live" than as a set of forms to keep in sync.
 */

import { useActionState, useState } from "react";
import { MediaInput } from "@/components/admin/MediaInput";
import {
  createHeroSlide,
  createRecognitionLogo,
  type SiteContentState,
} from "@/lib/home/admin-actions";

const INITIAL: SiteContentState = { ok: false };

const FIELD =
  "border-mist bg-paper focus:border-ink text-body-sm h-11 w-full rounded-xs border px-3 outline-none";
const LABEL = "text-label text-stone mb-1 block uppercase tracking-[1.5px]";
const SUBMIT =
  "bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 rounded-xs px-5 py-2.5 text-body-sm font-medium transition-colors";

function Err({ message }: { message?: string }) {
  if (!message) return null;
  return <span className="text-caption text-madder mt-1 block">{message}</span>;
}

export function HeroSlideForm() {
  const [state, action, isPending] = useActionState(createHeroSlide, INITIAL);
  const [kind, setKind] = useState<"image" | "video">("image");

  return (
    <form action={action} className="border-mist bg-paper rounded-card border p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={LABEL}>Type</span>
          <select
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as "image" | "video")}
            className={FIELD}
          >
            <option value="image">Image</option>
            <option value="video">Video</option>
          </select>
        </label>

        <label className="block">
          <span className={LABEL}>Order (lower shows first)</span>
          <input name="position" type="number" min={0} defaultValue={0} className={FIELD} />
        </label>

        <div className="sm:col-span-2">
          <MediaInput
            name="mediaUrl"
            folder="hero"
            required
            label={kind === "video" ? "Video" : "Image"}
            accept={kind === "video" ? "video/mp4,video/webm" : "image/*"}
            error={state.fieldErrors?.mediaUrl}
            hint={
              kind === "video"
                ? "Short and silent — it plays muted and loops. MP4 (H.264) plays everywhere."
                : "Landscape works best; this is the full-bleed banner."
            }
            // Picking a file tells us what it actually is, so the form can
            // correct a wrong Type choice instead of saving a video as an
            // image (which would render a broken <img> on the homepage).
            onKindDetected={setKind}
            // Intrinsic size lets "show the whole image" size the frame to
            // the artwork instead of cropping the artwork into a frame.
            dimensionFields={{ width: "mediaWidth", height: "mediaHeight" }}
          />
        </div>

        {kind === "video" && (
          <div className="sm:col-span-2">
            <MediaInput
              name="posterUrl"
              folder="hero"
              label="Poster image (optional)"
              accept="image/*"
              error={state.fieldErrors?.posterUrl}
              hint="Shown while the clip loads and if a phone refuses autoplay. Without one the browser falls back to the clip's first frame."
            />
          </div>
        )}

        {kind === "image" && (
          <div className="sm:col-span-2">
            <MediaInput
              name="mobileMediaUrl"
              folder="hero"
              label="Phone version (optional)"
              accept="image/*"
              hint="Use when one file can't serve both — a wide banner loses its sides on a phone, a tall one loses its top and bottom on desktop."
            />
          </div>
        )}

        <label className="block">
          <span className={LABEL}>How it fills the frame</span>
          <select name="fit" defaultValue="cover" className={FIELD}>
            <option value="cover">Fill the frame (crops the edges)</option>
            <option value="contain">Show the whole image (no cropping)</option>
          </select>
          <span className="text-caption text-stone mt-1 block">
            Pick "show the whole image" for artwork, posters, or anything with text in it — the
            banner then sets its own height so nothing is cropped at any width.
          </span>
        </label>

        <label className="text-body-sm text-ink flex cursor-pointer items-start gap-2.5 sm:col-span-2">
          <input type="checkbox" name="showOverlay" defaultChecked className="accent-ink mt-1" />
          <span>
            Print the headline over the image
            <span className="text-body-sm text-stone block">
              Turn this OFF for a designed banner that already has its wording built in — otherwise
              the same words appear twice. The headline is still used for the slide's accessible
              name.
            </span>
          </span>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={LABEL}>Focus across (%)</span>
            <input
              name="focalX"
              type="number"
              min={0}
              max={100}
              defaultValue={50}
              className={FIELD}
            />
          </label>
          <label className="block">
            <span className={LABEL}>Focus down (%)</span>
            <input
              name="focalY"
              type="number"
              min={0}
              max={100}
              defaultValue={50}
              className={FIELD}
            />
          </label>
          <span className="text-caption text-stone col-span-2 block">
            Where the subject sits. 50/50 is centre; use 50/20 to keep a face near the top from
            being cropped when the frame fills.
          </span>
        </div>

        {kind === "image" && (
          <label className="block sm:col-span-2">
            <span className={LABEL}>Alt text</span>
            <input
              name="alt"
              maxLength={200}
              placeholder="What the photo shows"
              className={FIELD}
            />
          </label>
        )}

        <label className="block">
          <span className={LABEL}>Kicker</span>
          <input name="kicker" maxLength={80} placeholder="New this week" className={FIELD} />
        </label>

        <label className="block">
          <span className={LABEL}>Headline</span>
          <input
            name="headline"
            required
            maxLength={120}
            placeholder="Stories woven by hand."
            className={FIELD}
          />
          <Err message={state.fieldErrors?.headline} />
        </label>

        <label className="block sm:col-span-2">
          <span className={LABEL}>Subhead</span>
          <input name="subhead" maxLength={240} className={FIELD} />
        </label>

        <label className="block">
          <span className={LABEL}>Button label</span>
          <input name="ctaLabel" maxLength={40} placeholder="Browse the haat" className={FIELD} />
          <Err message={state.fieldErrors?.ctaLabel} />
        </label>

        <label className="block">
          <span className={LABEL}>Button link</span>
          <input name="ctaHref" maxLength={300} placeholder="/c" className={FIELD} />
        </label>

        <label className="block">
          <span className={LABEL}>What's clickable</span>
          <select name="linkMode" defaultValue="button" className={FIELD}>
            <option value="button">Button only</option>
            <option value="media">The whole image / video</option>
          </select>
          <Err message={state.fieldErrors?.linkMode} />
        </label>

        <label className="block">
          <span className={LABEL}>Hold for (seconds)</span>
          <input
            name="durationSeconds"
            type="number"
            min={2}
            max={60}
            defaultValue={6}
            className={FIELD}
          />
          <span className="text-caption text-stone mt-1 block">
            How long before the next slide. Video ignores this and runs to the end of the clip.
          </span>
        </label>

        {kind === "video" && (
          <label className="text-body-sm text-ink flex cursor-pointer items-start gap-2.5 sm:col-span-2">
            <input type="checkbox" name="allowAudio" className="accent-ink mt-1" />
            <span>
              Let viewers turn sound on
              <span className="text-body-sm text-stone block">
                Playback always starts muted — browsers block autoplaying audio, and a banner that
                makes noise unprompted is hostile. This just adds an unmute button.
              </span>
            </span>
          </label>
        )}

        <label className="block">
          <span className={LABEL}>Starts (optional)</span>
          <input name="startsAt" type="date" className={FIELD} />
        </label>

        <label className="block">
          <span className={LABEL}>Ends (optional)</span>
          <input name="endsAt" type="date" className={FIELD} />
          <Err message={state.fieldErrors?.endsAt} />
        </label>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={isPending} className={SUBMIT}>
          {isPending ? "Adding…" : "Add slide"}
        </button>
        {state.message && (
          <p
            role="status"
            className={state.ok ? "text-body-sm text-sage" : "text-body-sm text-madder"}
          >
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}

export function RecognitionLogoForm() {
  const [state, action, isPending] = useActionState(createRecognitionLogo, INITIAL);

  return (
    <form action={action} className="border-mist bg-paper rounded-card border p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={LABEL}>Organisation</span>
          <input name="name" required maxLength={80} placeholder="Supabase" className={FIELD} />
          <Err message={state.fieldErrors?.name} />
        </label>

        <label className="block">
          <span className={LABEL}>Relationship</span>
          <select name="group" defaultValue="supported_by" className={FIELD}>
            <option value="grant_from">Grant from</option>
            <option value="backed_by">Backed by</option>
            <option value="supported_by">Supported by</option>
            <option value="featured_in">Featured in</option>
          </select>
          <span className="text-caption text-stone mt-1 block">
            Pick the one that's literally true — the strip prints this label under the logo.
          </span>
        </label>

        <div className="sm:col-span-2">
          <MediaInput
            name="logoUrl"
            folder="recognition"
            required
            label="Logo"
            accept="image/*"
            error={state.fieldErrors?.logoUrl}
            hint="A transparent PNG or SVG sits best — the strip renders logos in full colour."
          />
        </div>

        <label className="block">
          <span className={LABEL}>Link (optional)</span>
          <input name="href" maxLength={300} placeholder="https://supabase.com" className={FIELD} />
        </label>

        <label className="block">
          <span className={LABEL}>Order</span>
          <input name="position" type="number" min={0} defaultValue={0} className={FIELD} />
        </label>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={isPending} className={SUBMIT}>
          {isPending ? "Adding…" : "Add logo"}
        </button>
        {state.message && (
          <p
            role="status"
            className={state.ok ? "text-body-sm text-sage" : "text-body-sm text-madder"}
          >
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
