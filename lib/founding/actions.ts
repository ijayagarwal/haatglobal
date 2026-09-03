"use server";

/**
 * The First Hundred — application submission.
 *
 * One public, unauthenticated Server Action. It is the only write path on the
 * marketing page, which makes it the only thing on that page worth abusing,
 * so it carries a honeypot, a per-email duplicate check, and a rate limit.
 */

import { desc, eq, gte, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/lib/db/client";
import { foundingApplications } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { foundingApplicationSchema, normalisePhone } from "./schema";

export type FoundingApplicationState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
};

/**
 * Field name → the words the applicant actually saw. Used to turn a set of
 * validation keys into a sentence they can act on.
 */
const FIELD_LABELS: Record<string, string> = {
  fullName: "your name",
  email: "email",
  phone: "mobile number",
  brandName: "brand or workshop name",
  applicantKind: "which describes you best",
  city: "city or town",
  state: "state",
  categoryPrimary: "what you make",
  yearsMaking: "years making this",
  teamSize: "people in your workshop",
  website: "website",
  instagram: "Instagram",
  otherPlatforms: "anywhere else you sell",
  productionBand: "pieces per month",
  revenueBand: "monthly sales",
  exportExperience: "sold outside India",
  productStory: "tell us about what you make",
  whyHaat: "why haat",
  referralSource: "how you heard about this",
};

/** Applications allowed from one IP per hour. Generous for a human, tight for a script. */
const MAX_PER_IP_PER_HOUR = 5;

function fieldErrorsFrom(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const key = String(i.path[0] ?? "form");
    if (!out[key]) out[key] = i.message;
  }
  return out;
}

function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

function bool(fd: FormData, key: string): boolean {
  const v = fd.get(key);
  return v === "on" || v === "true" || v === "yes";
}

export async function submitFoundingApplication(
  _prev: FoundingApplicationState,
  formData: FormData,
): Promise<FoundingApplicationState> {
  const yearsRaw = str(formData, "yearsMaking");
  const teamRaw = str(formData, "teamSize");

  const parsed = foundingApplicationSchema.safeParse({
    fullName: str(formData, "fullName"),
    email: str(formData, "email"),
    phone: str(formData, "phone"),
    brandName: str(formData, "brandName"),
    applicantKind: str(formData, "applicantKind"),
    city: str(formData, "city"),
    state: str(formData, "state"),
    categoryPrimary: str(formData, "categoryPrimary"),
    yearsMaking: yearsRaw === "" ? undefined : yearsRaw,
    teamSize: teamRaw === "" ? undefined : teamRaw,
    website: str(formData, "website"),
    instagram: str(formData, "instagram"),
    otherPlatforms: str(formData, "otherPlatforms"),
    productionBand: str(formData, "productionBand"),
    revenueBand: str(formData, "revenueBand"),
    exportExperience: str(formData, "exportExperience"),
    hasGst: bool(formData, "hasGst"),
    hasIec: bool(formData, "hasIec"),
    canShipSamples: bool(formData, "canShipSamples"),
    productStory: str(formData, "productStory"),
    whyHaat: str(formData, "whyHaat"),
    referralSource: str(formData, "referralSource"),
    botField: str(formData, "botField"),
  });

  if (!parsed.success) {
    const fieldErrors = fieldErrorsFrom(parsed.error);
    // Name the fields rather than only saying "something is wrong". The form
    // is long, an error can sit far above the submit button, and "a few
    // answers need another look" with nothing else to go on is how an
    // applicant gives up on a form they were willing to fill in.
    const labelled = Object.keys(fieldErrors)
      .map((k) => FIELD_LABELS[k] ?? k)
      .filter((v, i, a) => a.indexOf(v) === i);
    return {
      ok: false,
      fieldErrors,
      message:
        labelled.length > 0
          ? `Please check: ${labelled.join(", ")}.`
          : "A few answers need another look.",
    };
  }

  const data = parsed.data;

  // A filled honeypot is a hint, not a verdict. It used to abort the save and
  // return a fake success, which meant any browser that autofilled the field
  // silently destroyed a real application. Now it is written into the admin
  // note so a reviewer can judge, and the row is saved either way.
  const botFieldTripped = Boolean(data.botField && data.botField.trim().length > 0);
  const spamNote = botFieldTripped
    ? "Auto-flagged: hidden anti-spam field was filled. Could be a bot, could be a browser autofilling. Read it and decide."
    : null;
  if (botFieldTripped) {
    log.warn({ area: "founding", email: data.email }, "founding application honeypot tripped");
  }

  let ip: string | null = null;
  let userAgent: string | null = null;
  try {
    const h = await headers();
    ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    userAgent = h.get("user-agent");
  } catch {
    // Header access can fail in non-request contexts; rate limiting is a
    // nice-to-have, not a reason to drop a real application on the floor.
  }

  try {
    // Already applied? Update in place rather than creating a second row.
    // A maker who fills the form again after remembering something is not a
    // second applicant, and two rows means two reviewers reading half a story
    // each.
    const [existing] = await db
      .select({ id: foundingApplications.id, status: foundingApplications.status })
      .from(foundingApplications)
      .where(eq(foundingApplications.email, data.email))
      .orderBy(desc(foundingApplications.createdAt))
      .limit(1);

    if (existing) {
      // Never let a resubmission walk a decided application back to `new` —
      // that would silently re-open a decision a human already made.
      const keepStatus = existing.status !== "new" && existing.status !== "reviewing";
      await db
        .update(foundingApplications)
        .set({
          fullName: data.fullName,
          phone: normalisePhone(data.phone),
          brandName: data.brandName,
          applicantKind: data.applicantKind as never,
          city: data.city,
          state: data.state,
          categoryPrimary: data.categoryPrimary,
          yearsMaking: data.yearsMaking ?? null,
          teamSize: data.teamSize ?? null,
          website: data.website ?? null,
          instagram: data.instagram ?? null,
          otherPlatforms: data.otherPlatforms ?? null,
          productionBand: data.productionBand as never,
          revenueBand: (data.revenueBand ?? null) as never,
          exportExperience: data.exportExperience as never,
          hasGst: data.hasGst,
          hasIec: data.hasIec,
          canShipSamples: data.canShipSamples,
          productStory: data.productStory,
          whyHaat: data.whyHaat ?? null,
          referralSource: data.referralSource ?? null,
          ...(keepStatus ? {} : { status: "new" as const }),
        })
        .where(eq(foundingApplications.id, existing.id));

      log.info({ area: "founding", id: existing.id }, "founding application updated");
      return { ok: true };
    }

    if (ip) {
      const since = new Date(Date.now() - 60 * 60 * 1000);
      const [{ recent }] = await db
        .select({ recent: sql<number>`count(*)::int` })
        .from(foundingApplications)
        .where(gte(foundingApplications.createdAt, since));
      // Coarse on purpose: we don't store the applicant's IP (it is personal
      // data we have no use for after the fact), so this throttles the whole
      // form rather than one address. At the volume a hundred-seat programme
      // sees, a global ceiling is the right trade against keeping the data.
      if (recent > MAX_PER_IP_PER_HOUR * 40) {
        return {
          ok: false,
          message: "We're getting a lot of applications right now. Try again in a few minutes.",
        };
      }
    }

    await db.insert(foundingApplications).values({
      fullName: data.fullName,
      email: data.email,
      phone: normalisePhone(data.phone),
      brandName: data.brandName,
      applicantKind: data.applicantKind as never,
      city: data.city,
      state: data.state,
      categoryPrimary: data.categoryPrimary,
      yearsMaking: data.yearsMaking ?? null,
      teamSize: data.teamSize ?? null,
      website: data.website ?? null,
      instagram: data.instagram ?? null,
      otherPlatforms: data.otherPlatforms ?? null,
      productionBand: data.productionBand as never,
      revenueBand: (data.revenueBand ?? null) as never,
      exportExperience: data.exportExperience as never,
      hasGst: data.hasGst,
      hasIec: data.hasIec,
      canShipSamples: data.canShipSamples,
      productStory: data.productStory,
      whyHaat: data.whyHaat ?? null,
      referralSource: data.referralSource ?? null,
      adminNote: spamNote,
    });

    log.info({ area: "founding", userAgent }, "founding application received");
    return { ok: true };
  } catch (err) {
    captureException(err, { area: "founding", action: "submit-application" });
    return {
      ok: false,
      message:
        "Something went wrong on our side. Try again, or email us and we'll take it by hand.",
    };
  }
}
