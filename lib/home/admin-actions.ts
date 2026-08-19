"use server";

/**
 * Admin CRUD for the homepage hero slideshow + recognition strip.
 *
 * Media is referenced by URL, not uploaded here: the same validator the
 * seller photo pipeline uses (`normalizeImageUrl`) guards image and poster
 * links, and committed files under /public cover the logos we ship with.
 */

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { heroSlides, recognitionLogos } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { createSiteMediaUploadTicket } from "@/lib/storage/site-media";

export type SiteContentState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
};

export type UploadTicketResult =
  | { ok: true; signedUrl: string; token: string; publicUrl: string; kind: "image" | "video" }
  | { ok: false; message: string };

/**
 * Mint a signed URL the browser uploads to directly.
 *
 * The file never travels through this action — Vercel caps a serverless
 * request body around 4.5 MB regardless of `serverActions.bodySizeLimit`, so
 * a hero clip sent through an action fails in production while working
 * perfectly on localhost. The client PUTs to the signed URL and then submits
 * the resulting public URL in the same field a pasted link would fill, so
 * downstream there is exactly one code path.
 */
export async function createSiteMediaTicket(input: {
  folder: string;
  mediaType: string;
  bytes: number;
}): Promise<UploadTicketResult> {
  await requireAdmin("/admin/homepage");
  try {
    const ticket = await createSiteMediaUploadTicket({
      folder: String(input?.folder ?? "misc"),
      mediaType: String(input?.mediaType ?? ""),
      bytes: Number(input?.bytes ?? 0),
    });
    log.info({ folder: input.folder, kind: ticket.kind }, "site media ticket minted");
    return {
      ok: true,
      signedUrl: ticket.signedUrl,
      token: ticket.token,
      publicUrl: ticket.publicUrl,
      kind: ticket.kind,
    };
  } catch (err) {
    captureException(err, { area: "site-content", action: "media-ticket" });
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Couldn't start the upload.",
    };
  }
}

/**
 * A media reference: either a root-relative path we serve ourselves
 * (/recognition/x.svg) or an absolute https URL. Anything else — http,
 * protocol-relative, javascript: — is rejected.
 */
const mediaRef = z
  .string()
  .trim()
  .min(1, "Add a link or path.")
  .max(2000)
  .refine((v) => v.startsWith("/") || /^https:\/\//i.test(v), {
    message: "Use an https:// link or a /path from the public folder.",
  });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v && v !== "" ? v : undefined));

const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v !== "" ? new Date(v) : undefined))
  .refine((v) => v === undefined || !Number.isNaN(v.getTime()), "That date didn't parse.");

function fieldErrorsFrom(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const key = String(i.path[0] ?? "form");
    if (!out[key]) out[key] = i.message;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Hero slides
// ---------------------------------------------------------------------------

const heroSchema = z
  .object({
    kind: z.enum(["image", "video"]),
    mediaUrl: mediaRef,
    posterUrl: optionalText(2000),
    alt: optionalText(200),
    kicker: optionalText(80),
    headline: z.string().trim().min(2, "A slide needs a headline.").max(120),
    subhead: optionalText(240),
    ctaLabel: optionalText(40),
    ctaHref: optionalText(300),
    linkMode: z.enum(["button", "media"]).default("button"),
    /** Seconds in the form; stored as ms. Floor of 2s — anything faster is
     *  unreadable, which is a bug not a setting. */
    durationSeconds: z.coerce.number().int().min(2).max(60).default(6),
    allowAudio: z.boolean().default(false),
    mobileMediaUrl: optionalText(2000),
    fit: z.enum(["cover", "contain"]).default("cover"),
    focalX: z.coerce.number().int().min(0).max(100).default(50),
    focalY: z.coerce.number().int().min(0).max(100).default(50),
    /** Intrinsic size, measured in the browser. Blank when unknown (a pasted
     *  link, or a measurement that failed) — the frame then falls back to the
     *  fixed photographic box. */
    mediaWidth: z.coerce.number().int().positive().max(20000).optional(),
    mediaHeight: z.coerce.number().int().positive().max(20000).optional(),
    showOverlay: z.boolean().default(true),
    startsAt: optionalDate,
    endsAt: optionalDate,
    position: z.coerce.number().int().min(0).max(999).default(0),
  })
  .superRefine((data, ctx) => {
    // Half a CTA renders as a button that goes nowhere, or a link with no
    // label — neither is recoverable at render time.
    if ((data.ctaLabel && !data.ctaHref) || (data.ctaHref && !data.ctaLabel)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ctaLabel"],
        message: "A button needs both a label and a link — or neither.",
      });
    }
    if (data.startsAt && data.endsAt && data.endsAt <= data.startsAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endsAt"],
        message: "The end has to be after the start.",
      });
    }
    // "Whole media clickable" with nowhere to go is a slide that swallows
    // taps and does nothing.
    if (data.linkMode === "media" && !data.ctaHref) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["linkMode"],
        message: "Add a link before making the whole image clickable.",
      });
    }
    // A share/watch page is not a video file. <video src> needs the file
    // itself; pointing it at a YouTube or Vimeo page renders a dead player
    // with no error, which is the confusing failure worth naming here.
    if (data.kind === "video" && isVideoPageUrl(data.mediaUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["mediaUrl"],
        message:
          "That's a link to a video page, not a video file. Upload the clip here, or paste a direct .mp4 / .webm URL.",
      });
    }
  });

/** YouTube/Vimeo/Drive share links — pages, not playable media files. */
function isVideoPageUrl(url: string): boolean {
  return /(?:youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|drive\.google\.com|dropbox\.com\/s\/)/i.test(
    url,
  );
}

export async function createHeroSlide(
  _prev: SiteContentState | undefined,
  form: FormData,
): Promise<SiteContentState> {
  await requireAdmin("/admin/homepage");
  const str = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };

  const parsed = heroSchema.safeParse({
    kind: str("kind") || "image",
    mediaUrl: str("mediaUrl"),
    posterUrl: str("posterUrl"),
    alt: str("alt"),
    kicker: str("kicker"),
    headline: str("headline"),
    subhead: str("subhead"),
    ctaLabel: str("ctaLabel"),
    ctaHref: str("ctaHref"),
    linkMode: str("linkMode") || "button",
    durationSeconds: str("durationSeconds") || "6",
    allowAudio: form.get("allowAudio") != null,
    mobileMediaUrl: str("mobileMediaUrl"),
    fit: str("fit") || "cover",
    focalX: str("focalX") || "50",
    focalY: str("focalY") || "50",
    // Empty string must become undefined, not 0 — z.coerce would turn "" into
    // 0 and a zero dimension would produce an aspect-ratio of 0.
    mediaWidth: str("mediaWidth") || undefined,
    mediaHeight: str("mediaHeight") || undefined,
    showOverlay: form.get("showOverlay") != null,
    startsAt: str("startsAt"),
    endsAt: str("endsAt"),
    position: str("position") || "0",
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error.issues) };
  const d = parsed.data;

  try {
    await db.insert(heroSlides).values({
      kind: d.kind,
      mediaUrl: d.mediaUrl,
      posterUrl: d.posterUrl ?? null,
      alt: d.alt ?? null,
      kicker: d.kicker ?? null,
      headline: d.headline,
      subhead: d.subhead ?? null,
      ctaLabel: d.ctaLabel ?? null,
      ctaHref: d.ctaHref ?? null,
      linkMode: d.linkMode,
      durationMs: d.durationSeconds * 1000,
      allowAudio: d.allowAudio,
      mobileMediaUrl: d.mobileMediaUrl ?? null,
      fit: d.fit,
      focalX: d.focalX,
      focalY: d.focalY,
      mediaWidth: d.mediaWidth ?? null,
      mediaHeight: d.mediaHeight ?? null,
      showOverlay: d.showOverlay,
      startsAt: d.startsAt ?? null,
      endsAt: d.endsAt ?? null,
      position: d.position,
      active: true,
    });
  } catch (err) {
    captureException(err, { area: "site-content", action: "create-hero-slide" });
    return { ok: false, message: "Couldn't save that slide — please try again." };
  }

  log.info({ headline: d.headline, kind: d.kind }, "hero slide created");
  revalidatePath("/admin/homepage");
  revalidatePath("/");
  return { ok: true, message: "Slide added." };
}

export async function setHeroSlideActive(formData: FormData): Promise<void> {
  await requireAdmin("/admin/homepage");
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  try {
    await db.update(heroSlides).set({ active }).where(eq(heroSlides.id, id));
  } catch (err) {
    captureException(err, { area: "site-content", action: "toggle-hero-slide" });
  }
  revalidatePath("/admin/homepage");
  revalidatePath("/");
}

export async function deleteHeroSlide(formData: FormData): Promise<void> {
  await requireAdmin("/admin/homepage");
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  try {
    await db.delete(heroSlides).where(eq(heroSlides.id, id));
  } catch (err) {
    captureException(err, { area: "site-content", action: "delete-hero-slide" });
  }
  revalidatePath("/admin/homepage");
  revalidatePath("/");
}

/** Nudge a slide up or down the running order. */
export async function moveHeroSlide(formData: FormData): Promise<void> {
  await requireAdmin("/admin/homepage");
  const id = String(formData.get("id") ?? "");
  const delta = Number(formData.get("delta") ?? 0);
  if (!id || !Number.isFinite(delta) || delta === 0) return;
  try {
    // Clamp at zero so a slide can't be pushed to a negative position, which
    // would make the ordering read oddly in the admin list.
    await db
      .update(heroSlides)
      .set({ position: sql`GREATEST(0, ${heroSlides.position} + ${delta})` })
      .where(eq(heroSlides.id, id));
  } catch (err) {
    captureException(err, { area: "site-content", action: "move-hero-slide" });
  }
  revalidatePath("/admin/homepage");
  revalidatePath("/");
}

// ---------------------------------------------------------------------------
// Recognition logos
// ---------------------------------------------------------------------------

const logoSchema = z.object({
  name: z.string().trim().min(2, "Name the organisation.").max(80),
  logoUrl: mediaRef,
  href: optionalText(300),
  group: z.enum(["grant_from", "backed_by", "supported_by", "featured_in"]),
  position: z.coerce.number().int().min(0).max(999).default(0),
});

export async function createRecognitionLogo(
  _prev: SiteContentState | undefined,
  form: FormData,
): Promise<SiteContentState> {
  await requireAdmin("/admin/homepage");
  const str = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };

  const parsed = logoSchema.safeParse({
    name: str("name"),
    logoUrl: str("logoUrl"),
    href: str("href"),
    // Must stay inside the zod enum above — a fallback to a legacy value
    // stops being a fallback and becomes a validation failure.
    group: str("group") || "supported_by",
    position: str("position") || "0",
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error.issues) };
  const d = parsed.data;

  try {
    await db.insert(recognitionLogos).values({
      name: d.name,
      logoUrl: d.logoUrl,
      href: d.href ?? null,
      group: d.group,
      position: d.position,
      active: true,
    });
  } catch (err) {
    captureException(err, { area: "site-content", action: "create-logo" });
    return { ok: false, message: "Couldn't save that logo — please try again." };
  }

  revalidatePath("/admin/homepage");
  revalidatePath("/");
  return { ok: true, message: `${d.name} added.` };
}

/**
 * Change what a logo claims, in place.
 *
 * Everything else here is add-only, which is fine for records you'd replace
 * wholesale. A relationship label is different: it's the one field likely to
 * be wrong on rows that already exist (the seed defaults every logo to the
 * least-overclaiming value), and forcing delete-and-re-add to correct a
 * caption would make the honest label the expensive one to pick.
 */
export async function updateRecognitionLogoGroup(formData: FormData): Promise<void> {
  await requireAdmin("/admin/homepage");
  const id = String(formData.get("id") ?? "");
  const parsed = z
    .enum(["grant_from", "backed_by", "supported_by", "featured_in"])
    .safeParse(String(formData.get("group") ?? ""));
  if (!id || !parsed.success) return;

  try {
    await db
      .update(recognitionLogos)
      .set({ group: parsed.data })
      .where(eq(recognitionLogos.id, id));
    log.info({ id, group: parsed.data }, "recognition logo relabelled");
  } catch (err) {
    captureException(err, { area: "site-content", action: "update-logo-group" });
  }
  revalidatePath("/admin/homepage");
  revalidatePath("/");
}

/**
 * Re-frame an existing hero slide.
 *
 * The whole point of fit + focal point is correcting a crop you can only
 * judge once you SEE it on the live page. Without an update path an admin
 * would have to delete the slide and re-add it to nudge the focus, which is
 * exactly the friction that leaves banners badly cropped.
 */
export async function updateHeroSlideFraming(formData: FormData): Promise<void> {
  await requireAdmin("/admin/homepage");
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const parsed = z
    .object({
      fit: z.enum(["cover", "contain"]),
      focalX: z.coerce.number().int().min(0).max(100),
      focalY: z.coerce.number().int().min(0).max(100),
    })
    .safeParse({
      fit: String(formData.get("fit") ?? "cover"),
      focalX: String(formData.get("focalX") ?? "50"),
      focalY: String(formData.get("focalY") ?? "50"),
    });
  if (!parsed.success) return;

  try {
    await db.update(heroSlides).set(parsed.data).where(eq(heroSlides.id, id));
    log.info({ id, ...parsed.data }, "hero slide re-framed");
  } catch (err) {
    captureException(err, { area: "site-content", action: "update-hero-framing" });
  }
  revalidatePath("/admin/homepage");
  revalidatePath("/");
}

export async function setRecognitionLogoActive(formData: FormData): Promise<void> {
  await requireAdmin("/admin/homepage");
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  try {
    await db.update(recognitionLogos).set({ active }).where(eq(recognitionLogos.id, id));
  } catch (err) {
    captureException(err, { area: "site-content", action: "toggle-logo" });
  }
  revalidatePath("/admin/homepage");
  revalidatePath("/");
}

export async function deleteRecognitionLogo(formData: FormData): Promise<void> {
  await requireAdmin("/admin/homepage");
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  try {
    await db.delete(recognitionLogos).where(eq(recognitionLogos.id, id));
  } catch (err) {
    captureException(err, { area: "site-content", action: "delete-logo" });
  }
  revalidatePath("/admin/homepage");
  revalidatePath("/");
}
