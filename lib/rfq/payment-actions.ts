"use server";

/**
 * B2B contract payment actions — Plan P5.C056-059.
 *
 * Three sets of actions, one per payment method:
 *
 *   Wire (P5.C057):
 *     • submitWireUtr (buyer)  — buyer enters their bank's UTR
 *     • confirmWirePayment (admin) — admin verifies + flips status
 *     • rejectWirePayment (admin)  — admin bounces with reason
 *
 *   LC (P5.C058):
 *     • submitLcDocument (buyer)   — buyer uploads bank-issued LC URL
 *     • confirmLcDocument (seller) — seller acknowledges
 *
 *   Escrow (P5.C056) — auto-confirmed at MVP via markEscrowPaid;
 *     production wires this to the existing Razorpay International
 *     webhook handler.
 *
 * All cross-tenant-guarded: the buyer's actions verify the
 * contract belongs to their b2b_profile; seller actions verify
 * the contract's sellerId matches the requesting seller; admin
 * actions require type='admin'.
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { b2bProfiles, rfqContractPayments, rfqContracts } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { getSellerByUserId } from "@/lib/seller/onboarding";
import { requireTradeSeller } from "@/lib/seller/require-trade";

export type PaymentActionState = {
  ok: boolean;
  message?: string;
};

// ---------------------------------------------------------------------------
// Buyer: submitWireUtr
// ---------------------------------------------------------------------------

const wireUtrSchema = z.object({
  paymentId: z.string().uuid(),
  utrRef: z
    .string()
    .min(6, "UTR reference is shorter than expected — double-check the bank receipt.")
    .max(60, "UTR reference is too long.")
    .transform((v) => v.trim()),
  notes: z
    .string()
    .max(500)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined)),
});

export async function submitWireUtr(
  _prev: PaymentActionState | undefined,
  form: FormData,
): Promise<PaymentActionState> {
  const profile = await requireB2BBuyer("/b2b");

  const parsed = wireUtrSchema.safeParse({
    paymentId: form.get("paymentId"),
    utrRef: form.get("utrRef") ?? "",
    notes: form.get("notes") ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the UTR." };
  }
  const input = parsed.data;

  const payment = await loadBuyerPayment(input.paymentId, profile.id);
  if (!payment) return { ok: false, message: "Payment not found." };

  if (payment.method !== "wire") {
    return { ok: false, message: "This isn't a wire payment." };
  }
  if (payment.status === "confirmed") {
    return { ok: false, message: "This installment is already confirmed." };
  }

  try {
    await db
      .update(rfqContractPayments)
      .set({
        status: "submitted",
        bankWireUtrRef: input.utrRef,
        notes: input.notes ?? null,
        submittedAt: new Date(),
        rejectedAt: null,
      })
      .where(eq(rfqContractPayments.id, input.paymentId));
  } catch (err) {
    captureException(err, {
      area: "rfq",
      action: "wire-utr",
      paymentId: input.paymentId,
    });
    return { ok: false, message: "Couldn't save the UTR — please try again." };
  }

  log.info(
    { paymentId: input.paymentId, contractId: payment.contractId, buyerUserId: profile.id },
    "rfq wire UTR submitted",
  );

  revalidatePath(`/b2b/rfq/${payment.rfqId}/contract`);
  return { ok: true, message: "UTR submitted — admin will verify within 1 business day." };
}

// ---------------------------------------------------------------------------
// Admin: confirmWirePayment / rejectWirePayment
// ---------------------------------------------------------------------------

const adminWireConfirmSchema = z.object({
  paymentId: z.string().uuid(),
  notes: z
    .string()
    .max(500)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined)),
});

export async function confirmWirePayment(
  _prev: PaymentActionState | undefined,
  form: FormData,
): Promise<PaymentActionState> {
  await requireAdmin("/admin");

  const parsed = adminWireConfirmSchema.safeParse({
    paymentId: form.get("paymentId"),
    notes: form.get("notes") ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const input = parsed.data;

  const [payment] = await db
    .select()
    .from(rfqContractPayments)
    .where(eq(rfqContractPayments.id, input.paymentId))
    .limit(1);
  if (!payment) return { ok: false, message: "Payment not found." };
  if (payment.method !== "wire") {
    return { ok: false, message: "Only wire payments use admin confirmation." };
  }
  if (!payment.bankWireUtrRef) {
    return { ok: false, message: "No UTR on file — buyer hasn't submitted yet." };
  }

  try {
    await db
      .update(rfqContractPayments)
      .set({
        status: "confirmed",
        confirmedAt: new Date(),
        notes: input.notes ?? payment.notes,
      })
      .where(eq(rfqContractPayments.id, input.paymentId));
  } catch (err) {
    captureException(err, {
      area: "rfq",
      action: "admin-confirm-wire",
      paymentId: input.paymentId,
    });
    return { ok: false, message: "Couldn't confirm — please try again." };
  }

  log.info(
    { paymentId: input.paymentId, contractId: payment.contractId },
    "rfq wire payment confirmed by admin",
  );

  revalidatePath("/admin/payments");
  return { ok: true, message: "Confirmed." };
}

export async function rejectWirePayment(
  _prev: PaymentActionState | undefined,
  form: FormData,
): Promise<PaymentActionState> {
  await requireAdmin("/admin");

  const parsed = adminWireConfirmSchema.safeParse({
    paymentId: form.get("paymentId"),
    notes: form.get("notes") ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const input = parsed.data;

  try {
    await db
      .update(rfqContractPayments)
      .set({
        status: "rejected",
        rejectedAt: new Date(),
        notes: input.notes ?? null,
      })
      .where(eq(rfqContractPayments.id, input.paymentId));
  } catch (err) {
    captureException(err, { area: "rfq", action: "admin-reject-wire", paymentId: input.paymentId });
    return { ok: false, message: "Couldn't reject — please try again." };
  }

  revalidatePath("/admin/payments");
  return { ok: true, message: "Rejected." };
}

// ---------------------------------------------------------------------------
// Buyer: submitLcDocument
// ---------------------------------------------------------------------------

const lcSubmitSchema = z.object({
  paymentId: z.string().uuid(),
  lcDocumentUrl: z.string().url("LC document URL must be a valid URL."),
  notes: z
    .string()
    .max(500)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined)),
});

export async function submitLcDocument(
  _prev: PaymentActionState | undefined,
  form: FormData,
): Promise<PaymentActionState> {
  const profile = await requireB2BBuyer("/b2b");

  const parsed = lcSubmitSchema.safeParse({
    paymentId: form.get("paymentId"),
    lcDocumentUrl: form.get("lcDocumentUrl"),
    notes: form.get("notes") ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the LC URL." };
  }
  const input = parsed.data;

  const payment = await loadBuyerPayment(input.paymentId, profile.id);
  if (!payment) return { ok: false, message: "Payment not found." };
  if (payment.method !== "lc") {
    return { ok: false, message: "This isn't an LC payment." };
  }
  if (payment.status === "confirmed") {
    return { ok: false, message: "Seller has already confirmed this LC." };
  }

  try {
    await db
      .update(rfqContractPayments)
      .set({
        status: "submitted",
        lcDocumentUrl: input.lcDocumentUrl,
        notes: input.notes ?? null,
        submittedAt: new Date(),
        rejectedAt: null,
      })
      .where(eq(rfqContractPayments.id, input.paymentId));
  } catch (err) {
    captureException(err, { area: "rfq", action: "lc-submit", paymentId: input.paymentId });
    return { ok: false, message: "Couldn't save the LC — please try again." };
  }

  log.info(
    { paymentId: input.paymentId, contractId: payment.contractId, buyerUserId: profile.id },
    "rfq LC document submitted",
  );

  revalidatePath(`/b2b/rfq/${payment.rfqId}/contract`);
  return { ok: true, message: "LC submitted — seller will acknowledge shortly." };
}

// ---------------------------------------------------------------------------
// Seller: confirmLcDocument
// ---------------------------------------------------------------------------

const sellerConfirmLcSchema = z.object({
  paymentId: z.string().uuid(),
});

export async function confirmLcDocument(
  _prev: PaymentActionState | undefined,
  form: FormData,
): Promise<PaymentActionState> {
  const { profile } = await requireTradeSeller("/seller/contracts");
  const seller = await getSellerByUserId(profile.id);
  if (!seller) return { ok: false, message: "Seller profile missing." };

  const parsed = sellerConfirmLcSchema.safeParse({
    paymentId: form.get("paymentId"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const input = parsed.data;

  const [row] = await db
    .select({
      payment: rfqContractPayments,
      contractSellerId: rfqContracts.sellerId,
    })
    .from(rfqContractPayments)
    .innerJoin(rfqContracts, eq(rfqContracts.id, rfqContractPayments.contractId))
    .where(eq(rfqContractPayments.id, input.paymentId))
    .limit(1);
  if (!row) return { ok: false, message: "Payment not found." };
  if (row.contractSellerId !== seller.id) {
    return { ok: false, message: "Payment not found." };
  }
  if (row.payment.method !== "lc") {
    return { ok: false, message: "Only LC payments use seller acknowledgement." };
  }
  if (!row.payment.lcDocumentUrl) {
    return { ok: false, message: "Buyer hasn't uploaded the LC yet." };
  }
  if (row.payment.status === "confirmed") {
    return { ok: false, message: "Already acknowledged." };
  }

  try {
    await db
      .update(rfqContractPayments)
      .set({
        status: "confirmed",
        confirmedAt: new Date(),
      })
      .where(eq(rfqContractPayments.id, input.paymentId));
  } catch (err) {
    captureException(err, { area: "rfq", action: "lc-confirm", paymentId: input.paymentId });
    return { ok: false, message: "Couldn't confirm — please try again." };
  }

  log.info(
    { paymentId: input.paymentId, contractId: row.payment.contractId, sellerId: seller.id },
    "rfq LC acknowledged by seller",
  );

  revalidatePath(`/seller/contracts/${row.payment.contractId}`);
  return { ok: true, message: "LC acknowledged." };
}

// ---------------------------------------------------------------------------
// Escrow stub (P5.C056) — production wires to Razorpay webhook
// ---------------------------------------------------------------------------

const markEscrowSchema = z.object({
  paymentId: z.string().uuid(),
  paymentIntentId: z.string().min(1).max(120),
});

export async function markEscrowPaid(
  _prev: PaymentActionState | undefined,
  form: FormData,
): Promise<PaymentActionState> {
  const profile = await requireB2BBuyer("/b2b");

  const parsed = markEscrowSchema.safeParse({
    paymentId: form.get("paymentId"),
    paymentIntentId: form.get("paymentIntentId"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const input = parsed.data;

  const payment = await loadBuyerPayment(input.paymentId, profile.id);
  if (!payment) return { ok: false, message: "Payment not found." };
  if (payment.method !== "escrow") {
    return { ok: false, message: "This isn't an escrow payment." };
  }
  if (payment.status === "confirmed") {
    return { ok: false, message: "This installment is already confirmed." };
  }

  try {
    await db
      .update(rfqContractPayments)
      .set({
        status: "confirmed",
        escrowPaymentIntentId: input.paymentIntentId,
        submittedAt: new Date(),
        confirmedAt: new Date(),
      })
      .where(eq(rfqContractPayments.id, input.paymentId));
  } catch (err) {
    captureException(err, {
      area: "rfq",
      action: "escrow-paid",
      paymentId: input.paymentId,
    });
    return { ok: false, message: "Couldn't record the escrow payment — please try again." };
  }

  revalidatePath(`/b2b/rfq/${payment.rfqId}/contract`);
  return { ok: true, message: "Escrow payment recorded." };
}

// ---------------------------------------------------------------------------
// Cross-tenant load helper
// ---------------------------------------------------------------------------

async function loadBuyerPayment(paymentId: string, buyerUserId: string) {
  const [row] = await db
    .select({
      paymentId: rfqContractPayments.id,
      contractId: rfqContractPayments.contractId,
      method: rfqContractPayments.method,
      status: rfqContractPayments.status,
      rfqId: rfqContracts.rfqId,
    })
    .from(rfqContractPayments)
    .innerJoin(rfqContracts, eq(rfqContracts.id, rfqContractPayments.contractId))
    .innerJoin(b2bProfiles, eq(b2bProfiles.id, rfqContracts.b2bProfileId))
    .where(and(eq(rfqContractPayments.id, paymentId), eq(b2bProfiles.userId, buyerUserId)))
    .limit(1);
  return row ?? null;
}
