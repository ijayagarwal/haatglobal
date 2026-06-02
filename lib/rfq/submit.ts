"use server";

/**
 * RFQ submission action — Plan P5.C025.
 *
 * Validates the four-section form, resolves the buyer's
 * b2b_profile, inserts the row at `status='open'` with
 * `closesAt = now + 48h`, and redirects to the dashboard.
 *
 * Match-to-sellers + email notifications + AI re-rank live in
 * the next stretch (P5.C026-030). This action just persists.
 */

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { b2bProfiles, rfqs } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { track } from "@/lib/observability/analytics";
import { captureException } from "@/lib/observability/capture";
import {
  quantityBandFor,
  RFQ_CERTIFICATIONS,
  RFQ_MATERIALS,
  RFQ_OPEN_WINDOW_HOURS,
  RFQ_PAYMENT_TERMS,
} from "./constants";
import { matchRfq } from "./match";

export type SubmitRfqState = {
  ok: boolean;
  message?: string;
};

const VALID_MATERIALS = new Set<string>(RFQ_MATERIALS);
const VALID_CERTIFICATIONS = new Set<string>(RFQ_CERTIFICATIONS);
const VALID_PAYMENT_TERMS = new Set<string>(RFQ_PAYMENT_TERMS.map((p) => p.value));

const schema = z.object({
  categorySlug: z.string().min(1, "Pick a category."),
  specs: z.string().min(20, "Tell us a bit more — at least 20 characters.").max(4_000),
  referenceImageUrls: z.array(z.string().url()).max(5, "Up to 5 reference images.").default([]),
  materials: z.array(z.string()).max(10).default([]),
  quantity: z.coerce.number().int().min(1).max(1_000_000),
  /** USD price in dollars-and-cents text form (we accept 12 / 12.50 etc). */
  targetUnitPriceUsd: z
    .string()
    .max(20)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined)),
  deadline: z.string().optional(),
  destinationCountry: z.string().length(2),
  certifications: z.array(z.string()).max(10).default([]),
  paymentTerms: z.array(z.string()).max(10).default([]),
  sampleRequested: z.coerce.boolean().optional().default(false),
});

export async function submitRfq(
  _prev: SubmitRfqState | undefined,
  form: FormData,
): Promise<SubmitRfqState> {
  const profile = await requireB2BBuyer("/b2b/rfq/new");

  const parsed = schema.safeParse({
    categorySlug: form.get("categorySlug"),
    specs: form.get("specs"),
    referenceImageUrls: form
      .getAll("referenceImageUrls")
      .map(String)
      .filter((v) => v.length > 0),
    materials: form
      .getAll("materials")
      .map(String)
      .filter((v) => VALID_MATERIALS.has(v)),
    quantity: form.get("quantity"),
    targetUnitPriceUsd: form.get("targetUnitPriceUsd") ?? undefined,
    deadline: form.get("deadline") ?? undefined,
    destinationCountry: form.get("destinationCountry"),
    certifications: form
      .getAll("certifications")
      .map(String)
      .filter((v) => VALID_CERTIFICATIONS.has(v)),
    paymentTerms: form
      .getAll("paymentTerms")
      .map(String)
      .filter((v) => VALID_PAYMENT_TERMS.has(v)),
    sampleRequested: form.get("sampleRequested") === "on",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the form.",
    };
  }
  const input = parsed.data;

  // Resolve the b2b profile row.
  const [b2b] = await db
    .select({ id: b2bProfiles.id })
    .from(b2bProfiles)
    .where(eq(b2bProfiles.userId, profile.id))
    .limit(1);
  if (!b2b) {
    return { ok: false, message: "Finish the business signup first." };
  }

  // Pure conversions.
  const targetUnitPriceUsdMinor = input.targetUnitPriceUsd
    ? Math.round(Number.parseFloat(input.targetUnitPriceUsd) * 100)
    : null;
  if (
    targetUnitPriceUsdMinor !== null &&
    (!Number.isFinite(targetUnitPriceUsdMinor) || targetUnitPriceUsdMinor < 0)
  ) {
    return { ok: false, message: "Target unit price must be a positive number." };
  }
  const deadline = input.deadline ? new Date(input.deadline) : null;
  if (deadline && Number.isNaN(deadline.getTime())) {
    return { ok: false, message: "Deadline must be a real date." };
  }

  const closesAt = new Date(Date.now() + RFQ_OPEN_WINDOW_HOURS * 60 * 60 * 1000);

  let rfqId: string;
  try {
    const [inserted] = await db
      .insert(rfqs)
      .values({
        userId: profile.id,
        b2bProfileId: b2b.id,
        categorySlug: input.categorySlug,
        specs: input.specs,
        referenceImageUrls: input.referenceImageUrls,
        materials: input.materials,
        quantity: input.quantity,
        quantityBand: quantityBandFor(input.quantity),
        targetUnitPriceUsdMinor,
        deadline,
        destinationCountry: input.destinationCountry.toUpperCase(),
        certifications: input.certifications,
        paymentTerms: input.paymentTerms,
        sampleRequested: input.sampleRequested,
        status: "open",
        closesAt,
      })
      .returning({ id: rfqs.id });
    if (!inserted) {
      return { ok: false, message: "Could not save your RFQ — please try again." };
    }
    rfqId = inserted.id;

    log.info(
      {
        rfqId,
        userId: profile.id,
        categorySlug: input.categorySlug,
        quantity: input.quantity,
        destinationCountry: input.destinationCountry,
      },
      "rfq submitted",
    );
    track({
      event: "rfq_submitted",
      distinctId: profile.id,
      properties: {
        rfqId,
        category: input.categorySlug,
        quantity: input.quantity,
        sampleRequested: input.sampleRequested,
      },
    });
  } catch (err) {
    captureException(err, { area: "rfq", action: "submit" });
    return { ok: false, message: "Couldn't save your RFQ — please try again." };
  }

  // Fan out to trade-tier sellers via the matcher (P5.C027-028).
  // Awaited so the buyer's dashboard renders with quote-invite
  // counts present, not empty. A matcher failure is logged + the
  // buyer still reaches the dashboard (admin can re-run).
  try {
    await matchRfq(rfqId);
  } catch (err) {
    captureException(err, { area: "rfq", action: "match", rfqId });
  }

  // Send the buyer to their dashboard.
  redirect("/b2b/dashboard");
}
