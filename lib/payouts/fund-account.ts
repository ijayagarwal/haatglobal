import "server-only";

/**
 * ensureSellerFundAccount — make a seller payable through RazorpayX.
 *
 * The automated payout path needs a RazorpayX fund account per seller. The
 * column for it existed from the start, but nothing ever created one, so the
 * daily batch skipped every seller ("missing fund account") and no payout
 * was ever sent. This creates the contact + fund account on demand from the
 * seller's own verified bank details and stores both ids, so it happens once.
 */

import { eq } from "drizzle-orm";
import { decryptField } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { bankAccounts, sellers, users } from "@/lib/db/schema";
import { getPayoutProvider } from "@/lib/integrations/payouts";
import { log } from "@/lib/log";

export type EnsureFundAccountResult =
  | { ok: true; fundAccountId: string }
  | {
      ok: false;
      reason: "no_bank_account" | "bank_unverified" | "provider_error" | "invalid_bank_details";
      message: string;
    };

export async function ensureSellerFundAccount(sellerId: string): Promise<EnsureFundAccountResult> {
  const [row] = await db
    .select({
      fundAccountId: sellers.razorpayxFundAccountId,
      contactId: sellers.razorpayxContactId,
      businessName: sellers.businessName,
      bankAccountId: sellers.bankAccountId,
      ownerName: users.name,
      ownerEmail: users.email,
      ownerPhone: users.phone,
    })
    .from(sellers)
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(eq(sellers.id, sellerId))
    .limit(1);
  if (!row) return { ok: false, reason: "no_bank_account", message: "Seller not found." };
  if (row.fundAccountId) return { ok: true, fundAccountId: row.fundAccountId };
  if (!row.bankAccountId) {
    return { ok: false, reason: "no_bank_account", message: "No bank account on file." };
  }

  const [bank] = await db
    .select()
    .from(bankAccounts)
    .where(eq(bankAccounts.id, row.bankAccountId))
    .limit(1);
  if (!bank) return { ok: false, reason: "no_bank_account", message: "No bank account on file." };
  if (!bank.verified) {
    return {
      ok: false,
      reason: "bank_unverified",
      message: "The seller's bank account hasn't passed verification yet.",
    };
  }

  let accountNumber: string;
  try {
    accountNumber = decryptField(bank.accountNumberEncrypted);
  } catch {
    return {
      ok: false,
      reason: "provider_error",
      message: "Couldn't read the stored account number (encryption key mismatch?).",
    };
  }

  const result = await getPayoutProvider().registerBankAccount({
    sellerId,
    existingContactId: row.contactId,
    contactName: row.businessName ?? row.ownerName ?? bank.accountHolderName,
    email: row.ownerEmail,
    phone: row.ownerPhone,
    accountHolderName: bank.verifiedName ?? bank.accountHolderName,
    ifsc: bank.ifsc,
    accountNumber,
  });
  if (!result.ok) {
    log.warn({ sellerId, reason: result.reason }, "fund account registration failed");
    return result;
  }

  await db
    .update(sellers)
    .set({ razorpayxContactId: result.contactId, razorpayxFundAccountId: result.fundAccountId })
    .where(eq(sellers.id, sellerId));
  log.info({ sellerId }, "seller fund account registered");
  return { ok: true, fundAccountId: result.fundAccountId };
}
