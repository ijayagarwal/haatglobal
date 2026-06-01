import { desc, eq } from "drizzle-orm";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { buyerPaymentMethods } from "@/lib/db/schema";
import { AddCardForm } from "./AddCardForm";
import { PaymentMethodRow } from "./PaymentMethodRow";

export const metadata = {
  title: "Payment methods",
  robots: { index: false, follow: false },
};

/**
 * /account/payment-methods — Plan P4.C066.
 *
 * Saved methods + an "Add a card" form. Vault tokens only — raw PAN
 * never crosses our server (the provider tokenises before the
 * descriptor lands on `buyer_payment_methods`).
 *
 * At MVP the only payment-method flavour is `card`. PayPal saved-
 * methods + Apple/Google Pay device tokens land per their own
 * runbooks.
 */
export default async function AccountPaymentMethodsPage() {
  const profile = await requireUser("/account/payment-methods");

  const rows = await db
    .select({
      id: buyerPaymentMethods.id,
      brand: buyerPaymentMethods.brand,
      last4: buyerPaymentMethods.last4,
      expMonth: buyerPaymentMethods.expMonth,
      expYear: buyerPaymentMethods.expYear,
      isDefault: buyerPaymentMethods.isDefault,
      provider: buyerPaymentMethods.provider,
    })
    .from(buyerPaymentMethods)
    .where(eq(buyerPaymentMethods.userId, profile.id))
    .orderBy(desc(buyerPaymentMethods.isDefault), desc(buyerPaymentMethods.createdAt));

  return (
    <div className="flex flex-col gap-8">
      <section>
        <h2 className="font-serif text-h2 mb-1">Payment methods</h2>
        <p className="text-body text-stone">
          Cards stored here never touch our servers — your bank's vault holds the details and we use
          a token to charge them.
        </p>
      </section>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No cards saved yet."
            description="Save a card to make checkout three clicks instead of eight on your next visit."
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.id}>
              <PaymentMethodRow method={r} />
            </li>
          ))}
        </ul>
      )}

      <Card>
        <h3 className="font-serif text-h3 mb-3">Add a card</h3>
        <AddCardForm />
      </Card>
    </div>
  );
}
