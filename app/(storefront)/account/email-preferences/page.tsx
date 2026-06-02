import { requireUser } from "@/lib/auth/session";
import { EmailPreferencesForm } from "./EmailPreferencesForm";

export const metadata = {
  title: "Email preferences",
};

/**
 * /account/email-preferences — Plan P5.C069.
 *
 * Three buyer-controllable toggles. Transactional emails (order
 * receipts, contract events) are exempt by design + not exposed.
 */
export default async function EmailPreferencesPage() {
  const profile = await requireUser("/account/email-preferences");

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h2 className="font-serif text-h2 text-ink leading-tight">Email preferences</h2>
        <p className="text-body text-stone mt-2 max-w-prose">
          Choose what lands in your inbox. Order receipts and contract events always send — they're
          the record of business between you, the seller, and haat.
        </p>
      </header>

      <EmailPreferencesForm
        initial={{
          marketingOptIn: profile.marketingOptIn,
          priceDropOptIn: profile.priceDropOptIn,
          backInStockOptIn: profile.backInStockOptIn,
        }}
      />
    </div>
  );
}
