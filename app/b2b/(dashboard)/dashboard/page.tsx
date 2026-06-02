import { eq } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { b2bProfiles } from "@/lib/db/schema";

export const metadata = { title: "haat trade dashboard" };

/**
 * /b2b/dashboard — Plan P5.C018.
 *
 * The buyer's procurement home. Four sections matching the spec:
 *   • Outgoing RFQs
 *   • Received quotes
 *   • Sample orders
 *   • Contracts
 *
 * All four read empty at this stretch (the underlying schemas land
 * in P5.C026-050). Each card carries a stub empty-state that names
 * the chunk where it wires up — so a buyer landing here today sees
 * "RFQ flow lands next" rather than a confusing blank surface.
 */
export default async function B2BDashboardPage() {
  const profile = await requireB2BBuyer("/b2b/dashboard");
  const [b2b] = await db
    .select()
    .from(b2bProfiles)
    .where(eq(b2bProfiles.userId, profile.id))
    .limit(1);
  if (!b2b) return null; // layout would have redirected

  return (
    <main className="mx-auto max-w-[1080px] px-6 py-12 md:px-8 md:py-16">
      <header className="mb-10">
        <p className="text-label text-indigo mb-3 uppercase tracking-[2px]">haat trade</p>
        <h1 className="font-serif text-h1 text-ink leading-tight">{b2b.businessName}</h1>
        <p className="text-body text-stone mt-2">
          Procurement home. Submit an RFQ → audit-tier sellers bid → compare side-by-side → order a
          $1 sample → commit to bulk.
        </p>
        {!b2b.businessEmailVerifiedAt && (
          <div className="border-amber bg-amber-l mt-4 rounded-card border p-3 text-body-sm">
            <p className="text-amber font-medium">Verify your business email</p>
            <p className="text-ink/80 mt-1">
              Sellers only see RFQs from verified accounts. Check {b2b.businessEmail} for the link
              we sent.
            </p>
          </div>
        )}
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <header className="mb-3 flex items-baseline justify-between">
            <h2 className="font-serif text-h3">Outgoing RFQs</h2>
            <Link
              href="/b2b/rfq/new"
              className="text-body-sm text-indigo underline-offset-4 hover:underline"
            >
              New →
            </Link>
          </header>
          <EmptyState
            title="No RFQs yet."
            description="Submit your first request — trade-tier sellers usually bid within 24 hours."
          />
        </Card>

        <Card>
          <header className="mb-3 flex items-baseline justify-between">
            <h2 className="font-serif text-h3">Received quotes</h2>
          </header>
          <EmptyState
            title="Quotes land here."
            description="Side-by-side comparison + a 'Best match' callout on the AI's top pick once your first RFQ lands."
          />
        </Card>

        <Card>
          <header className="mb-3 flex items-baseline justify-between">
            <h2 className="font-serif text-h3">Sample orders</h2>
          </header>
          <EmptyState
            title="$1 samples per supplier."
            description="haat subsidises a sample DHL Express shipment so you can hold the goods before committing."
          />
        </Card>

        <Card>
          <header className="mb-3 flex items-baseline justify-between">
            <h2 className="font-serif text-h3">Contracts</h2>
          </header>
          <EmptyState
            title="Accepted quotes land here."
            description="Each comes with a PDF contract + e-signature; both sides sign before fulfillment."
          />
        </Card>
      </div>

      <section className="mt-10">
        <Card>
          <h2 className="font-serif text-h3 mb-3">Your sourcing brief</h2>
          {b2b.sourcingInterests ? (
            <dl className="text-body-sm flex flex-col gap-2">
              <Row label="Categories" value={b2b.sourcingInterests.categories.join(" · ")} />
              <Row label="Typical quantity" value={b2b.sourcingInterests.typicalQuantityBand} />
              <Row label="Target markets" value={b2b.sourcingInterests.targetMarkets.join(" · ")} />
            </dl>
          ) : (
            <p className="text-body-sm text-stone">
              Tell us what you source so the matcher picks the right sellers.{" "}
              <Link
                href="/business/onboarding"
                className="text-indigo underline-offset-4 hover:underline"
              >
                Finish the wizard →
              </Link>
            </p>
          )}
          {b2b.sourcingInterests && (
            <Link
              href="/business/onboarding"
              className="text-caption text-stone hover:text-ink mt-4 inline-block underline-offset-4 hover:underline"
            >
              Update preferences →
            </Link>
          )}
        </Card>
      </section>
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-stone uppercase tracking-[1px] text-caption">{label}</dt>
      <dd className="text-ink text-end">{value}</dd>
    </div>
  );
}
