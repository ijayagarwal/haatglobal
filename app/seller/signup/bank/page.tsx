import { eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BankForm } from "@/components/seller/BankForm";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { bankAccounts, sellers, users } from "@/lib/db/schema";
import { ensureSellerSetup, isSellerOnboarded } from "@/lib/seller/onboarding";

export const metadata = { title: "Bank account" };

/**
 * Step 5 — Bank account.
 *
 * The seller's first payout destination. Verified by a mocked penny-drop;
 * the account number is encrypted at rest (lib/crypto), only the last four
 * digits are kept in clear. Once verified, the seller's onboarding journey
 * is functionally complete — the completion page + tier banner land in
 * P2.C031–035; for now the success state Continues to /seller.
 */
export default async function BankStepPage() {
  const profile = await requireUser("/seller/signup/bank");
  await ensureSellerSetup(profile.id);

  const [seller] = await db.select().from(sellers).where(eq(sellers.userId, profile.id)).limit(1);
  if (seller && isSellerOnboarded(seller)) redirect("/seller");

  const existing = seller?.bankAccountId
    ? (
        await db
          .select({
            last4: bankAccounts.accountNumberLast4,
            ifsc: bankAccounts.ifsc,
            verifiedName: bankAccounts.verifiedName,
            verified: bankAccounts.verified,
          })
          .from(bankAccounts)
          .where(eq(bankAccounts.id, seller.bankAccountId))
          .limit(1)
      )[0]
    : null;

  const [userRow] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, profile.id))
    .limit(1);

  return (
    <div>
      <h1 className="font-serif text-h1 mb-2">Where should we send your payouts?</h1>
      <p className="text-body text-stone mb-8">
        We send a ₹1 deposit to confirm the account is yours, then we never touch it again until you
        have something to be paid for.
      </p>

      <div className="rounded-card border-mist bg-paper border p-5 md:p-6">
        <BankForm
          alreadyVerified={Boolean(existing?.verified)}
          existingMasked={existing ? `****${existing.last4}` : null}
          existingIfsc={existing?.ifsc ?? null}
          existingName={existing?.verifiedName ?? null}
          defaultName={userRow?.name ?? seller?.businessName ?? null}
        />
      </div>

      <div className="mt-10 flex items-center justify-between">
        <Link
          href="/seller/signup/gst"
          className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
        >
          Back
        </Link>
      </div>
    </div>
  );
}
