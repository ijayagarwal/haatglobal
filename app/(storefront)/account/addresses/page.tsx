import { desc, eq } from "drizzle-orm";
import { AddressEditor } from "@/components/buyer/account/AddressEditor";
import { requireUser } from "@/lib/auth/session";
import { CHECKOUT_COUNTRIES, type CheckoutCountry } from "@/lib/checkout/schema";
import { db } from "@/lib/db/client";
import { buyerAddresses } from "@/lib/db/schema";
import { resolveCountry } from "@/lib/preferences/country";

export const metadata = {
  title: "Address book",
};

/**
 * /account/addresses — the buyer's saved-address book. Pre-populates the
 * country dropdown to the cookie-resolved destination so the first
 * address takes one fewer tap.
 *
 * Updating a saved address NEVER touches historical orders (those
 * snapshot at checkout into orders.shipTo, by design).
 */
export default async function AddressBookPage() {
  const profile = await requireUser("/account/addresses");
  const [addresses, detectedCountry] = await Promise.all([
    db
      .select()
      .from(buyerAddresses)
      .where(eq(buyerAddresses.userId, profile.id))
      .orderBy(desc(buyerAddresses.isDefault), desc(buyerAddresses.createdAt)),
    resolveCountry(),
  ]);
  const defaultCountry: CheckoutCountry = (CHECKOUT_COUNTRIES as readonly string[]).includes(
    detectedCountry ?? "",
  )
    ? (detectedCountry as CheckoutCountry)
    : "US";

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h2 className="font-serif text-h2 text-ink leading-tight">Address book</h2>
        <p className="text-body text-stone mt-2 max-w-prose">
          Saved ship-to addresses. Pick one at checkout instead of retyping. Updating an address
          here never changes orders you've already placed — those keep their original snapshot.
        </p>
      </header>

      <AddressEditor addresses={addresses} defaultCountry={defaultCountry} />
    </div>
  );
}
