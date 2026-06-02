"use server";

/**
 * Seller quote-submit action — Plan P5.C034.
 *
 * Upserts a row in rfq_quotes for (rfqId, sellerId). The matcher
 * (P5.C027) already inserted a row at status='invited'; this flips
 * it to 'submitted' + writes the seller's numbers in one round-trip.
 *
 * Side effects after the upsert:
 *   • notifyBuyerOfFirstQuote(rfqId) — idempotent on rfqId, only
 *     the first arrival fires the buyer email.
 *   • analytics: quote_submitted.
 *   • revalidate the seller's RFQ detail + list so they immediately
 *     see "Submitted" + the competitiveness pill.
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { rfqQuotes, rfqs } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { track } from "@/lib/observability/analytics";
import { captureException } from "@/lib/observability/capture";
import { getSellerByUserId } from "@/lib/seller/onboarding";
import { requireTradeSeller } from "@/lib/seller/require-trade";
import { RFQ_PAYMENT_TERMS } from "./constants";
import { notifyBuyerOfFirstQuote } from "./notify-buyer";

export type SubmitQuoteState = {
  ok: boolean;
  message?: string;
};

const VALID_PAYMENT_TERMS = new Set<string>(RFQ_PAYMENT_TERMS.map((p) => p.value));

const schema = z.object({
  rfqId: z.string().uuid(),
  unitPriceUsd: z
    .string()
    .min(1, "Enter your per-unit price.")
    .max(20)
    .transform((v) => v.trim()),
  moq: z.coerce.number().int().min(1, "MOQ must be at least 1.").max(10_000_000),
  leadTimeDays: z.coerce.number().int().min(1).max(365),
  validityDays: z.coerce.number().int().min(1).max(180),
  paymentTerms: z.array(z.string()).min(1, "Pick at least one acceptable payment term.").max(5),
  certificationsHeld: z.array(z.string()).max(20).default([]),
  notes: z
    .string()
    .max(2_000)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined)),
  attachmentUrls: z.array(z.string().url()).max(5).default([]),
});

export async function submitQuote(
  _prev: SubmitQuoteState | undefined,
  form: FormData,
): Promise<SubmitQuoteState> {
  const profile = await requireTradeSeller(`/seller/rfqs`);
  const seller = await getSellerByUserId(profile.profile.id);
  if (!seller) {
    return { ok: false, message: "Seller profile missing — contact support." };
  }

  const parsed = schema.safeParse({
    rfqId: form.get("rfqId"),
    unitPriceUsd: form.get("unitPriceUsd"),
    moq: form.get("moq"),
    leadTimeDays: form.get("leadTimeDays"),
    validityDays: form.get("validityDays"),
    paymentTerms: form
      .getAll("paymentTerms")
      .map(String)
      .filter((v) => VALID_PAYMENT_TERMS.has(v)),
    certificationsHeld: form
      .getAll("certificationsHeld")
      .map(String)
      .filter((v) => v.length > 0),
    notes: form.get("notes") ?? undefined,
    attachmentUrls: form
      .getAll("attachmentUrls")
      .map(String)
      .filter((v) => v.length > 0),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the form fields.",
    };
  }
  const input = parsed.data;

  const unitPriceUsdMinor = Math.round(Number.parseFloat(input.unitPriceUsd) * 100);
  if (!Number.isFinite(unitPriceUsdMinor) || unitPriceUsdMinor < 0) {
    return { ok: false, message: "Unit price must be a positive number." };
  }

  // Guard: the RFQ must still be open. The matcher's pre-write
  // invited the seller; if the buyer cancelled or the window
  // elapsed, no quote may land.
  const [rfqRow] = await db
    .select({
      status: rfqs.status,
      closesAt: rfqs.closesAt,
      certifications: rfqs.certifications,
    })
    .from(rfqs)
    .where(eq(rfqs.id, input.rfqId))
    .limit(1);
  if (!rfqRow) {
    return { ok: false, message: "RFQ not found." };
  }
  if (rfqRow.status !== "open" || new Date(rfqRow.closesAt).getTime() <= Date.now()) {
    return { ok: false, message: "This RFQ is no longer accepting quotes." };
  }

  // Only retain claims for certs the RFQ actually asked for — no
  // way for sellers to inflate the cert badge with unrelated entries.
  const requestedCerts = new Set(rfqRow.certifications);
  const certificationsHeld = input.certificationsHeld.filter((c) => requestedCerts.has(c));

  // We need the prior status to decide whether to fire the
  // buyer-first-quote notification. Resubmits (submitted →
  // submitted) must not re-fire; only invited → submitted does.
  let priorStatus: typeof rfqQuotes.$inferSelect.status | null = null;
  try {
    const [prior] = await db
      .select({ status: rfqQuotes.status })
      .from(rfqQuotes)
      .where(and(eq(rfqQuotes.rfqId, input.rfqId), eq(rfqQuotes.sellerId, seller.id)))
      .limit(1);
    priorStatus = prior?.status ?? null;

    const result = await db
      .update(rfqQuotes)
      .set({
        status: "submitted",
        unitPriceUsdMinor,
        moq: input.moq,
        leadTimeDays: input.leadTimeDays,
        validityDays: input.validityDays,
        paymentTerms: input.paymentTerms,
        certificationsHeld,
        notes: input.notes ?? null,
        attachmentUrls: input.attachmentUrls,
        submittedAt: new Date(),
        // Resubmit closes any buyer counter-quote round (P5.C043).
        // Seller's fresh numbers supersede the counter; the buyer's
        // next move is accept-or-decline these.
        counterOffer: null,
      })
      .where(and(eq(rfqQuotes.rfqId, input.rfqId), eq(rfqQuotes.sellerId, seller.id)))
      .returning({ id: rfqQuotes.id });

    if (result.length === 0) {
      return { ok: false, message: "You weren't invited to quote on this RFQ." };
    }

    log.info(
      { rfqId: input.rfqId, sellerId: seller.id, quoteId: result[0]?.id },
      "rfq quote submitted",
    );
    track({
      event: "rfq_quote_submitted",
      distinctId: profile.profile.id,
      properties: {
        rfqId: input.rfqId,
        sellerId: seller.id,
        unitPriceUsdMinor,
        moq: input.moq,
        leadTimeDays: input.leadTimeDays,
      },
    });
  } catch (err) {
    captureException(err, { area: "rfq", action: "quote-submit", rfqId: input.rfqId });
    return { ok: false, message: "Couldn't save your quote — please try again." };
  }

  // Buyer notification: only fires on the seller's *first* submit
  // (invited → submitted). Resubmits skip this. The sender's own
  // (template, rfqId) idempotency key in Resend is the second line
  // of defence across the cohort.
  if (priorStatus === "invited") {
    void notifyBuyerOfFirstQuote(input.rfqId);
  }

  revalidatePath(`/seller/rfqs/${input.rfqId}`);
  revalidatePath("/seller/rfqs");

  return { ok: true, message: "Quote submitted." };
}
