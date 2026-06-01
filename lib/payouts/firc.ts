import "server-only";

/**
 * FIRC orchestrator — Plan P4.C074.
 *
 * Public entry: `generateFircForPayout(payoutId)`. Loads the payout
 * + seller + bank-account decorative fields, renders the PDF, uploads
 * to Supabase Storage under the seller's namespace, persists the
 * canonical path on `payouts.firc_url`.
 *
 * Idempotent — re-running on a payout that already has fircUrl is a
 * no-op. The webhook calls this fire-and-forget; a failed render
 * doesn't roll back the payout's `paid` flip.
 */

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { bankAccounts, payouts, sellers } from "@/lib/db/schema";
import { generateFirc } from "@/lib/docs/firc";
import { uploadSellerDoc } from "@/lib/docs/store";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

export type FircResult =
  | { ok: true; fircUrl: string; alreadyExisted: boolean }
  | { ok: false; reason: "payout_not_found" | "not_paid" | "internal_error"; message: string };

export async function generateFircForPayout(payoutId: string): Promise<FircResult> {
  const [payout] = await db
    .select({
      id: payouts.id,
      sellerId: payouts.sellerId,
      status: payouts.status,
      utr: payouts.utr,
      amountInrMinor: payouts.amountInrMinor,
      sourceBreakdown: payouts.sourceBreakdown,
      settledAt: payouts.settledAt,
      fircUrl: payouts.fircUrl,
    })
    .from(payouts)
    .where(eq(payouts.id, payoutId))
    .limit(1);
  if (!payout) {
    return { ok: false, reason: "payout_not_found", message: "Payout not found." };
  }
  if (payout.status !== "paid") {
    return { ok: false, reason: "not_paid", message: "FIRCs only mint for paid payouts." };
  }
  if (payout.fircUrl) {
    return { ok: true, fircUrl: payout.fircUrl, alreadyExisted: true };
  }
  if (!payout.sellerId) {
    return { ok: false, reason: "payout_not_found", message: "Payout seller missing." };
  }
  if (!payout.utr || !payout.settledAt) {
    return {
      ok: false,
      reason: "not_paid",
      message: "Payout is paid but UTR + settled_at aren't populated yet.",
    };
  }

  // Resolve seller + bank decorative fields. Seller business name is
  // for the certificate header; bank last4 + IFSC are informational.
  const [seller] = await db
    .select({
      businessName: sellers.businessName,
      bankAccountId: sellers.bankAccountId,
    })
    .from(sellers)
    .where(eq(sellers.id, payout.sellerId))
    .limit(1);

  let bankAccountLast4: string | null = null;
  let ifsc: string | null = null;
  if (seller?.bankAccountId) {
    const [bank] = await db
      .select({ last4: bankAccounts.accountNumberLast4, ifsc: bankAccounts.ifsc })
      .from(bankAccounts)
      .where(eq(bankAccounts.id, seller.bankAccountId))
      .limit(1);
    if (bank) {
      bankAccountLast4 = bank.last4 ?? null;
      ifsc = bank.ifsc ?? null;
    }
  }

  try {
    const doc = await generateFirc({
      sellerId: payout.sellerId,
      sellerBusinessName: seller?.businessName ?? "haat seller",
      payoutId: payout.id,
      utr: payout.utr,
      amountInrMinor: Number(payout.amountInrMinor),
      settledAt: payout.settledAt,
      sources: (payout.sourceBreakdown ?? []).map((s) => ({
        currency: s.currency,
        amountMinor: s.amountMinor,
        inrMinor: s.inrMinor,
      })),
      bankAccountLast4,
      ifsc,
    });

    const uploaded = await uploadSellerDoc(payout.sellerId, doc);
    await db.update(payouts).set({ fircUrl: uploaded.path }).where(eq(payouts.id, payout.id));

    log.info(
      { payoutId: payout.id, sellerId: payout.sellerId, path: uploaded.path },
      "FIRC generated",
    );
    return { ok: true, fircUrl: uploaded.path, alreadyExisted: false };
  } catch (err) {
    captureException(err, { tags: { area: "payouts", action: "firc" } });
    return {
      ok: false,
      reason: "internal_error",
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
