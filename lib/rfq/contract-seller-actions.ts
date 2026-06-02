"use server";

/**
 * Seller-side RFQ contract actions — Plan P5.C053-054.
 *
 * Two server actions:
 *   • signSellerContract — captures the typed seller signature on
 *     a contract for which the seller has not yet signed. Writes
 *     to rfq_contract_signatures with party='seller'.
 *   • markMilestone — posts a production milestone (optional
 *     photo URLs + plain-text note). Enforced single per (contract,
 *     milestone) at the DB; the canPostMilestone helper guards in
 *     code so the buyer sees a friendly error instead of a 500.
 *
 * Both actions cross-tenant-guard via the contract's sellerId vs
 * the requesting seller's id.
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { rfqContractSignatures, rfqContracts, rfqProductionMilestones } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { getSellerByUserId } from "@/lib/seller/onboarding";
import { requireTradeSeller } from "@/lib/seller/require-trade";
import { canPostMilestone, MILESTONES, type Milestone } from "./milestone-progression";

export type SellerContractActionState = {
  ok: boolean;
  message?: string;
};

// ---------------------------------------------------------------------------
// signSellerContract — Plan P5.C053
// ---------------------------------------------------------------------------

const signSchema = z.object({
  contractId: z.string().uuid(),
  signatureName: z
    .string()
    .min(2, "Type your full name to sign.")
    .max(120, "Signature is too long.")
    .transform((v) => v.trim()),
});

export async function signSellerContract(
  _prev: SellerContractActionState | undefined,
  form: FormData,
): Promise<SellerContractActionState> {
  const { profile } = await requireTradeSeller("/seller/contracts");
  const seller = await getSellerByUserId(profile.id);
  if (!seller) {
    return { ok: false, message: "Seller profile missing — contact support." };
  }

  const parsed = signSchema.safeParse({
    contractId: form.get("contractId"),
    signatureName: form.get("signatureName") ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Type your full name to sign.",
    };
  }
  const input = parsed.data;

  const [contract] = await db
    .select({ id: rfqContracts.id, sellerId: rfqContracts.sellerId })
    .from(rfqContracts)
    .where(eq(rfqContracts.id, input.contractId))
    .limit(1);
  if (!contract) {
    return { ok: false, message: "Contract not found." };
  }
  if (contract.sellerId !== seller.id) {
    return { ok: false, message: "Contract not found." };
  }

  const [existing] = await db
    .select({ id: rfqContractSignatures.id })
    .from(rfqContractSignatures)
    .where(
      and(
        eq(rfqContractSignatures.contractId, contract.id),
        eq(rfqContractSignatures.party, "seller"),
      ),
    )
    .limit(1);
  if (existing) {
    return { ok: false, message: "You've already signed this contract." };
  }

  const ip = await readClientIp();
  try {
    await db.insert(rfqContractSignatures).values({
      contractId: contract.id,
      party: "seller",
      signatureName: input.signatureName,
      signedAt: new Date(),
      signatureIp: ip,
    });
  } catch (err) {
    captureException(err, { area: "rfq", action: "sign-seller-contract", contractId: contract.id });
    return { ok: false, message: "Couldn't save your signature — please try again." };
  }

  log.info(
    { contractId: contract.id, sellerId: seller.id },
    "rfq contract counter-signed by seller",
  );

  revalidatePath(`/seller/contracts/${contract.id}`);
  revalidatePath("/seller/contracts");
  return { ok: true, message: "Signed." };
}

// ---------------------------------------------------------------------------
// markMilestone — Plan P5.C054
// ---------------------------------------------------------------------------

const milestoneSchema = z.object({
  contractId: z.string().uuid(),
  milestone: z.enum(MILESTONES),
  photos: z.array(z.string().url()).max(5).default([]),
  sellerNote: z
    .string()
    .max(1_000)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined)),
});

export async function markMilestone(
  _prev: SellerContractActionState | undefined,
  form: FormData,
): Promise<SellerContractActionState> {
  const { profile } = await requireTradeSeller("/seller/contracts");
  const seller = await getSellerByUserId(profile.id);
  if (!seller) {
    return { ok: false, message: "Seller profile missing — contact support." };
  }

  const parsed = milestoneSchema.safeParse({
    contractId: form.get("contractId"),
    milestone: form.get("milestone"),
    photos: form
      .getAll("photos")
      .map(String)
      .filter((v) => v.length > 0),
    sellerNote: form.get("sellerNote") ?? undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the milestone update form.",
    };
  }
  const input = parsed.data;

  const [contract] = await db
    .select({ id: rfqContracts.id, sellerId: rfqContracts.sellerId })
    .from(rfqContracts)
    .where(eq(rfqContracts.id, input.contractId))
    .limit(1);
  if (!contract) {
    return { ok: false, message: "Contract not found." };
  }
  if (contract.sellerId !== seller.id) {
    return { ok: false, message: "Contract not found." };
  }

  const reached = await db
    .select({ milestone: rfqProductionMilestones.milestone })
    .from(rfqProductionMilestones)
    .where(eq(rfqProductionMilestones.contractId, contract.id));
  const alreadyReached = reached.map((r) => r.milestone) as Milestone[];

  const pre = canPostMilestone({ milestone: input.milestone, alreadyReached });
  if (!pre.ok) {
    return { ok: false, message: pre.reason };
  }

  try {
    await db.insert(rfqProductionMilestones).values({
      contractId: contract.id,
      milestone: input.milestone,
      reachedAt: new Date(),
      photos: input.photos,
      sellerNote: input.sellerNote ?? null,
    });
  } catch (err) {
    captureException(err, { area: "rfq", action: "mark-milestone", contractId: contract.id });
    return { ok: false, message: "Couldn't post the milestone — please try again." };
  }

  log.info(
    {
      contractId: contract.id,
      sellerId: seller.id,
      milestone: input.milestone,
      photoCount: input.photos.length,
    },
    "rfq contract milestone posted",
  );

  revalidatePath(`/seller/contracts/${contract.id}`);
  return { ok: true, message: "Milestone posted." };
}

async function readClientIp(): Promise<string | null> {
  try {
    const h = await headers();
    return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null;
  } catch {
    return null;
  }
}
