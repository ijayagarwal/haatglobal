import { and, count, eq, gte } from "drizzle-orm";
import Link from "next/link";
import { SettingsForm } from "@/components/buyer/account/SettingsForm";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { viewHistory } from "@/lib/db/schema";
import { resolveCountry } from "@/lib/preferences/country";
import { resolveCurrency } from "@/lib/preferences/currency";
import { viewHistoryRetentionStart } from "@/lib/view-history/cap";
import { ClearHistoryForm } from "./ClearHistoryForm";

export const metadata = {
  title: "Settings",
};

/**
 * /account/settings — profile (name, locale), marketing opt-in. Currency
 * and destination country live in cookies and are managed via the nav
 * pickers (single source of truth); we surface what they currently
 * resolve to as a read-only summary at the bottom so the buyer sees
 * everything in one place.
 */
export default async function SettingsPage() {
  const profile = await requireUser("/account/settings");
  const [currency, country, [historyCountRow]] = await Promise.all([
    resolveCurrency(),
    resolveCountry(),
    db
      .select({ n: count() })
      .from(viewHistory)
      .where(
        and(
          eq(viewHistory.userId, profile.id),
          gte(viewHistory.lastViewedAt, viewHistoryRetentionStart()),
        ),
      ),
  ]);
  const historyCount = Number(historyCountRow?.n ?? 0);

  return (
    <div className="flex flex-col gap-10">
      <header>
        <h2 className="font-serif text-h2 text-ink leading-tight">Settings</h2>
        <p className="text-body text-stone mt-2 max-w-prose">
          Your name, your language, how often we email. Saved instantly.
        </p>
      </header>

      <section className="border-mist bg-paper rounded-card border p-6">
        <SettingsForm
          initial={{
            name: profile.name ?? "",
            locale: "en",
            marketingOptIn: profile.marketingOptIn,
          }}
        />
      </section>

      <section className="border-mist bg-paper rounded-card border p-6">
        <h3 className="font-serif text-h3 mb-1">Browse preferences</h3>
        <p className="text-body-sm text-stone mb-4">
          Currency + destination drive landed-cost pricing across the storefront. Change them from
          the nav — the picker is in the top bar of every page.
        </p>
        <dl className="text-body-sm flex flex-col gap-3">
          <div className="flex justify-between gap-4">
            <dt className="text-stone">Currency</dt>
            <dd className="font-mono">{currency}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-stone">Destination country</dt>
            <dd className="font-mono">{country ?? "—"}</dd>
          </div>
        </dl>
        <p className="text-caption text-stone mt-4">
          Need to change it? Use the picker in the storefront nav.{" "}
          <Link href="/" className="text-ink underline-offset-4 hover:underline">
            Go to the haat
          </Link>
          .
        </p>
      </section>

      <section className="border-mist bg-paper rounded-card border p-6">
        <h3 className="font-serif text-h3 mb-1">Viewing history</h3>
        <p className="text-body-sm text-stone mb-4">
          We use the products you've opened in the last 90 days to power the "Continue browsing"
          strip on the home + category pages. Clearing wipes the list — your wishlist + orders stay
          put.
        </p>
        <ClearHistoryForm count={historyCount} />
      </section>
    </div>
  );
}
