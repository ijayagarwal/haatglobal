"use server";

/**
 * Buyer-side quote actions — Plan P5.C042-043.
 *
 * acceptQuote — locks the cohort: winning quote → accepted, losers
 *               → declined, RFQ → awarded, contract row written
 *               with typed buyer signature.
 *
 * counterQuote — one round only. Stores buyer's alternative
 *                price/lead-time/payment-terms in
 *                rfq_quotes.counterOffer + flips quote status to
 *                'countered'. Seller's next resubmit clears it.
 *
 * The PDF render is async-best-effort: contract row is written
 * synchronously so the buyer's redirect doesn't wait on PDF
 * generation. A failed render leaves pdfStoragePath NULL — the
 * contract page can re-render on demand (P5.C051+).
 */

import { and, eq, inArray, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import {
  b2bProfiles,
  categories,
  rfqContractPayments,
  rfqContractSignatures,
  rfqContracts,
  rfqQuotes,
  rfqs,
  sellers,
} from "@/lib/db/schema";
import { log } from "@/lib/log";
import { createNotification } from "@/lib/notifications/create";
import { track } from "@/lib/observability/analytics";
import { captureException } from "@/lib/observability/capture";
import { RFQ_PAYMENT_TERMS } from "./constants";
import { renderContractPdf } from "./contract-pdf";
import { uploadContractPdf } from "./contract-store";
import { derivePaymentPlan } from "./payment-paths";
import {
  type ContractTerms,
  canAcceptQuote,
  canCounterQuote,
  deriveContractTerms,
  LOSING_QUOTE_STATUSES_TO_DECLINE,
} from "./quote-lifecycle";

const VALID_PAYMENT_TERMS = new Set<string>(RFQ_PAYMENT_TERMS.map((p) => p.value));

export type QuoteActionState = {
  ok: boolean;
  message?: string;
  redirectTo?: string;
};

// ---------------------------------------------------------------------------
// acceptQuote
// ---------------------------------------------------------------------------

const acceptSchema = z.object({
  rfqId: z.string().uuid(),
  quoteId: z.string().uuid(),
  signatureName: z
    .string()
    .min(2, "Type your full name to sign.")
    .max(120, "Signature is too long.")
    .transform((v) => v.trim()),
});

export async function acceptQuote(
  _prev: QuoteActionState | undefined,
  form: FormData,
): Promise<QuoteActionState> {
  const profile = await requireB2BBuyer("/b2b");
  const parsed = acceptSchema.safeParse({
    rfqId: form.get("rfqId"),
    quoteId: form.get("quoteId"),
    signatureName: form.get("signatureName") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const input = parsed.data;

  // Cross-tenant guard: the RFQ must belong to this buyer.
  const [rfqRow] = await db
    .select()
    .from(rfqs)
    .where(and(eq(rfqs.id, input.rfqId), eq(rfqs.userId, profile.id)))
    .limit(1);
  if (!rfqRow) {
    return { ok: false, message: "RFQ not found." };
  }

  const [quote] = await db
    .select()
    .from(rfqQuotes)
    .where(and(eq(rfqQuotes.id, input.quoteId), eq(rfqQuotes.rfqId, input.rfqId)))
    .limit(1);
  if (!quote) {
    return { ok: false, message: "Quote not found." };
  }

  const pre = canAcceptQuote({
    rfqStatus: rfqRow.status,
    rfqClosesAt: rfqRow.closesAt,
    quoteStatus: quote.status,
    signatureName: input.signatureName,
  });
  if (!pre.ok) {
    return { ok: false, message: pre.reason };
  }

  const terms = deriveContractTerms({
    quote: {
      unitPriceUsdMinor: quote.unitPriceUsdMinor,
      leadTimeDays: quote.leadTimeDays,
      paymentTerms: quote.paymentTerms,
    },
    counterOffer: quote.counterOffer,
    rfqQuantity: rfqRow.quantity,
  });
  if (!terms) {
    return {
      ok: false,
      message: "This quote is missing required terms — ask the seller to resubmit.",
    };
  }

  const [b2b] = await db
    .select({ id: b2bProfiles.id, businessName: b2bProfiles.businessName })
    .from(b2bProfiles)
    .where(eq(b2bProfiles.userId, profile.id))
    .limit(1);
  if (!b2b) {
    return { ok: false, message: "Finish your business signup first." };
  }

  const now = new Date();
  const ip = await readClientIp();

  let contractId: string;
  try {
    contractId = await db.transaction(async (tx) => {
      // Winning quote → accepted.
      await tx
        .update(rfqQuotes)
        .set({ status: "accepted", acceptedAt: now, decidedAt: now })
        .where(eq(rfqQuotes.id, input.quoteId));

      // Every other still-active quote in the cohort → declined.
      await tx
        .update(rfqQuotes)
        .set({ status: "declined", decidedAt: now })
        .where(
          and(
            eq(rfqQuotes.rfqId, input.rfqId),
            ne(rfqQuotes.id, input.quoteId),
            inArray(rfqQuotes.status, LOSING_QUOTE_STATUSES_TO_DECLINE),
          ),
        );

      // RFQ → awarded.
      await tx
        .update(rfqs)
        .set({ status: "awarded", awardedQuoteId: input.quoteId, awardedAt: now })
        .where(eq(rfqs.id, input.rfqId));

      // Contract row.
      const [contract] = await tx
        .insert(rfqContracts)
        .values({
          rfqId: input.rfqId,
          quoteId: input.quoteId,
          sellerId: quote.sellerId,
          b2bProfileId: b2b.id,
          unitPriceUsdMinor: terms.unitPriceUsdMinor,
          quantity: terms.quantity,
          totalUsdMinor: terms.totalUsdMinor,
          leadTimeDays: terms.leadTimeDays,
          paymentTerms: terms.paymentTerms,
        })
        .returning({ id: rfqContracts.id });
      if (!contract) throw new Error("Could not write contract row");

      // Buyer e-signature → contract_signatures (P5.C051). The
      // seller's signature lands when they open the contract from
      // their dashboard (P5.C053).
      await tx.insert(rfqContractSignatures).values({
        contractId: contract.id,
        party: "buyer",
        signatureName: input.signatureName,
        signedAt: now,
        signatureIp: ip,
      });

      // Payment plan (P5.C056-059). One row per installment; the
      // contract's payment surfaces read this table to drive the
      // wire / LC / escrow UI.
      const plan = derivePaymentPlan(terms.totalUsdMinor, terms.paymentTerms);
      await tx.insert(rfqContractPayments).values(
        plan.installments.map((inst) => ({
          contractId: contract.id,
          method: plan.method,
          role: inst.role,
          percent: inst.percent,
          amountUsdMinor: inst.amountUsdMinor,
        })),
      );

      return contract.id;
    });
  } catch (err) {
    captureException(err, { area: "rfq", action: "accept-quote", rfqId: input.rfqId });
    return { ok: false, message: "Couldn't accept this quote — please try again." };
  }

  log.info(
    { rfqId: input.rfqId, quoteId: input.quoteId, contractId, buyerUserId: profile.id },
    "rfq quote accepted",
  );
  track({
    event: "quote_accepted",
    distinctId: profile.id,
    properties: {
      rfqId: input.rfqId,
      quoteId: input.quoteId,
      contractId,
      totalUsdMinor: terms.totalUsdMinor,
    },
  });

  // Best-effort PDF render — failure doesn't block the buyer's
  // success path. Contract row is the source of truth; the PDF
  // can be re-rendered on demand from the contract terms.
  void renderAndStoreContractPdf({
    rfqId: input.rfqId,
    contractId,
    quoteId: input.quoteId,
    sellerId: quote.sellerId,
    b2bProfileId: b2b.id,
    terms,
    buyer: { businessName: b2b.businessName, signatureName: input.signatureName, at: now },
  }).catch((err) => {
    captureException(err, { area: "rfq", action: "render-contract", rfqId: input.rfqId });
  });

  // Notify the winning seller. We look up sellers.userId by
  // quote.sellerId; cheap one-row query, fire-and-forget on
  // failure via the createNotification helper's internal catch.
  void (async () => {
    const [sellerOwner] = await db
      .select({ userId: sellers.userId })
      .from(sellers)
      .where(eq(sellers.id, quote.sellerId))
      .limit(1);
    if (sellerOwner?.userId) {
      await createNotification({
        userId: sellerOwner.userId,
        kind: "quote_accepted",
        title: "Your quote was accepted",
        body: `Buyer signed the contract for ${terms.quantity.toLocaleString("en-US")} units — open it on /seller/contracts.`,
        href: `/seller/contracts/${contractId}`,
        dedupeKey: `accept:${contractId}`,
      });
    }
  })();

  revalidatePath(`/b2b/rfq/${input.rfqId}/quotes`);
  revalidatePath("/b2b/dashboard");

  return {
    ok: true,
    message: "Quote accepted. Contract sealed.",
    redirectTo: `/b2b/rfq/${input.rfqId}/contract`,
  };
}

// ---------------------------------------------------------------------------
// counterQuote
// ---------------------------------------------------------------------------

const counterSchema = z.object({
  rfqId: z.string().uuid(),
  quoteId: z.string().uuid(),
  unitPriceUsd: z
    .string()
    .max(20)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined)),
  leadTimeDays: z.coerce.number().int().min(1).max(365).optional(),
  paymentTerms: z.array(z.string()).max(5).default([]),
  notes: z
    .string()
    .max(1_000)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined)),
});

export async function counterQuote(
  _prev: QuoteActionState | undefined,
  form: FormData,
): Promise<QuoteActionState> {
  const profile = await requireB2BBuyer("/b2b");
  const parsed = counterSchema.safeParse({
    rfqId: form.get("rfqId"),
    quoteId: form.get("quoteId"),
    unitPriceUsd: form.get("unitPriceUsd") ?? undefined,
    leadTimeDays: form.get("leadTimeDays") ?? undefined,
    paymentTerms: form
      .getAll("paymentTerms")
      .map(String)
      .filter((v) => VALID_PAYMENT_TERMS.has(v)),
    notes: form.get("notes") ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const input = parsed.data;

  const unitPriceUsdMinor = input.unitPriceUsd
    ? Math.round(Number.parseFloat(input.unitPriceUsd) * 100)
    : undefined;
  if (
    unitPriceUsdMinor != null &&
    (!Number.isFinite(unitPriceUsdMinor) || unitPriceUsdMinor <= 0)
  ) {
    return { ok: false, message: "Counter price must be a positive number." };
  }

  const [rfqRow] = await db
    .select()
    .from(rfqs)
    .where(and(eq(rfqs.id, input.rfqId), eq(rfqs.userId, profile.id)))
    .limit(1);
  if (!rfqRow) {
    return { ok: false, message: "RFQ not found." };
  }
  const [quote] = await db
    .select()
    .from(rfqQuotes)
    .where(and(eq(rfqQuotes.id, input.quoteId), eq(rfqQuotes.rfqId, input.rfqId)))
    .limit(1);
  if (!quote) {
    return { ok: false, message: "Quote not found." };
  }

  const pre = canCounterQuote({
    rfqStatus: rfqRow.status,
    rfqClosesAt: rfqRow.closesAt,
    quoteStatus: quote.status,
    hasExistingCounter: quote.counterOffer != null,
    counterOffer: {
      unitPriceUsdMinor,
      leadTimeDays: input.leadTimeDays,
      paymentTerms: input.paymentTerms,
      notes: input.notes,
    },
  });
  if (!pre.ok) {
    return { ok: false, message: pre.reason };
  }

  try {
    await db
      .update(rfqQuotes)
      .set({
        status: "countered",
        counterOffer: {
          unitPriceUsdMinor,
          leadTimeDays: input.leadTimeDays,
          paymentTerms: input.paymentTerms.length > 0 ? input.paymentTerms : undefined,
          notes: input.notes,
          at: new Date().toISOString(),
        },
      })
      .where(eq(rfqQuotes.id, input.quoteId));
  } catch (err) {
    captureException(err, { area: "rfq", action: "counter-quote", rfqId: input.rfqId });
    return { ok: false, message: "Couldn't save the counter — please try again." };
  }

  log.info(
    { rfqId: input.rfqId, quoteId: input.quoteId, buyerUserId: profile.id },
    "rfq quote countered",
  );

  revalidatePath(`/b2b/rfq/${input.rfqId}/quotes`);
  return { ok: true, message: "Counter sent to the seller." };
}

// ---------------------------------------------------------------------------
// PDF render side-effect
// ---------------------------------------------------------------------------

async function renderAndStoreContractPdf(args: {
  rfqId: string;
  contractId: string;
  quoteId: string;
  sellerId: string;
  b2bProfileId: string;
  terms: ContractTerms;
  buyer: { businessName: string; signatureName: string; at: Date };
}): Promise<void> {
  const [rfqRow] = await db
    .select({
      categorySlug: rfqs.categorySlug,
      specs: rfqs.specs,
      destinationCountry: rfqs.destinationCountry,
    })
    .from(rfqs)
    .where(eq(rfqs.id, args.rfqId))
    .limit(1);
  if (!rfqRow) return;

  const [seller] = await db
    .select({
      businessName: sellers.businessName,
      city: sellers.city,
      state: sellers.state,
    })
    .from(sellers)
    .where(eq(sellers.id, args.sellerId))
    .limit(1);
  if (!seller) return;

  const [b2b] = await db
    .select({ country: b2bProfiles.country })
    .from(b2bProfiles)
    .where(eq(b2bProfiles.id, args.b2bProfileId))
    .limit(1);
  if (!b2b) return;

  const [cat] = await db
    .select({ nameEn: categories.nameEn })
    .from(categories)
    .where(eq(categories.slug, rfqRow.categorySlug))
    .limit(1);

  const bytes = await renderContractPdf({
    rfqId: args.rfqId,
    contractDate: args.buyer.at,
    buyerBusinessName: args.buyer.businessName,
    buyerCountry: b2b.country,
    buyerSignatureName: args.buyer.signatureName,
    buyerSignatureAt: args.buyer.at,
    sellerBusinessName: seller.businessName ?? "Seller",
    sellerCity: seller.city,
    sellerState: seller.state,
    categoryLabel: cat?.nameEn ?? rfqRow.categorySlug,
    specs: rfqRow.specs,
    quantity: args.terms.quantity,
    unitPriceUsdMinor: args.terms.unitPriceUsdMinor,
    totalUsdMinor: args.terms.totalUsdMinor,
    leadTimeDays: args.terms.leadTimeDays,
    paymentTerms: args.terms.paymentTerms,
    destinationCountry: rfqRow.destinationCountry,
  });

  const path = await uploadContractPdf(args.rfqId, args.contractId, bytes);
  await db
    .update(rfqContracts)
    .set({ pdfStoragePath: path })
    .where(eq(rfqContracts.id, args.contractId));
}

async function readClientIp(): Promise<string | null> {
  try {
    const h = await headers();
    return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null;
  } catch {
    return null;
  }
}
