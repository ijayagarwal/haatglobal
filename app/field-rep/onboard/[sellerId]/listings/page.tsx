import { and, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { requireFieldRep } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { products, sellers, users } from "@/lib/db/schema";
import { repCreateDraftListing } from "@/lib/field-rep/actions";
import { formatDate } from "@/lib/i18n/format";

export const metadata = { title: "Listings — Rep mode" };

type Params = Promise<{ sellerId: string }>;

const LISTING_TARGET = 3;

/**
 * /field-rep/onboard/[sellerId]/listings — Plan P6.C013.
 *
 * Rep-mode listings overview. The rep can see the seller's first
 * three products as they arrive + start a fresh draft on the
 * seller's behalf. We don't replicate the AI Listing Creator UI
 * here — the seller's camera is the limiting factor, so we create
 * the draft + email the seller a direct link to the photos step.
 *
 * Scope: 404 if the seller isn't owned by this rep. Hard rule:
 * signup must be complete before any drafts can be started.
 */
export default async function FieldRepListingsPage({ params }: { params: Params }) {
  const rep = await requireFieldRep();
  const { sellerId } = await params;

  const [row] = await db
    .select({ seller: sellers, email: users.email })
    .from(sellers)
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(sellers.id, sellerId), eq(sellers.onboardedByUserId, rep.id)))
    .limit(1);
  if (!row?.seller) notFound();
  const seller = row.seller;

  const rows = await db
    .select({
      id: products.id,
      title: products.titleEn,
      status: products.status,
      createdAt: products.createdAt,
      publishedAt: products.publishedAt,
    })
    .from(products)
    .where(eq(products.sellerId, sellerId))
    .orderBy(desc(products.createdAt))
    .limit(20);

  const publishedCount = rows.filter((r) => r.status === "published").length;
  const progress = Math.min(publishedCount, LISTING_TARGET);
  const signupComplete = seller.onboardingCompletedAt !== null;

  return (
    <div>
      <p className="text-label text-stone mb-2 uppercase tracking-[2px]">
        <Link
          href={`/field-rep/onboard/${sellerId}`}
          className="underline-offset-4 hover:underline"
        >
          ← Onboarding
        </Link>
        <span className="text-madder ms-3 normal-case">Rep mode — every save audit-logged.</span>
      </p>

      <header className="mb-8 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="font-serif text-h1 mb-1">Listings</h1>
          <p className="text-body text-stone">
            Goal: {LISTING_TARGET} published — {progress} of {LISTING_TARGET} done.
          </p>
        </div>
        <Badge tone={progress >= LISTING_TARGET ? "sage" : "amber"}>
          {progress}/{LISTING_TARGET}
        </Badge>
      </header>

      <div className="border-mist bg-paper mb-6 rounded-card border p-5">
        <h2 className="font-serif text-h3 mb-2">Start a draft on the seller's behalf</h2>
        <p className="text-body-sm text-stone mb-4 max-w-prose">
          We create an empty draft owned by {seller.businessName ?? "the seller"} and email{" "}
          {row.email ?? "them"} a one-click link to the photos step. The seller finishes from their
          own camera — the AI writes the listing once photos and a few words land.
        </p>
        {signupComplete ? (
          <form action={repCreateDraftListing}>
            <input type="hidden" name="sellerId" value={sellerId} />
            <button
              type="submit"
              className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border bg-paper px-4 py-2 font-medium transition-colors"
            >
              Create draft + email link
            </button>
          </form>
        ) : (
          <p className="text-body-sm text-madder">
            Signup must be complete before listings can start. Finish the bank step first.
          </p>
        )}
      </div>

      <div className="border-mist bg-paper rounded-card border p-5">
        <h2 className="text-label text-stone mb-4 uppercase tracking-[2px]">Drafts & published</h2>
        {rows.length === 0 ? (
          <p className="text-body-sm text-stone">No products yet.</p>
        ) : (
          <ul className="divide-mist flex flex-col divide-y">
            {rows.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-body text-ink truncate">{p.title}</p>
                  <p className="text-caption text-stone">
                    {p.publishedAt
                      ? `Published ${formatDate(p.publishedAt)}`
                      : `Draft · ${formatDate(p.createdAt)}`}
                  </p>
                </div>
                <Badge tone={statusTone(p.status)}>{p.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function statusTone(status: string): "neutral" | "amber" | "sage" {
  if (status === "published") return "sage";
  if (status === "review") return "amber";
  return "neutral";
}
