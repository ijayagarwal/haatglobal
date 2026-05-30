import { and, desc, eq, isNull } from "drizzle-orm";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { requireFieldRep } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers, users } from "@/lib/db/schema";

export const metadata = { title: "Field rep · onboardings" };

/**
 * Field-rep landing — every seller this rep started.
 *
 * Scope is enforced server-side: where(onboarded_by_user_id = rep.id). A rep
 * never sees another rep's pipeline. (Admin oversight will live in P6.)
 *
 * Status column is a quick read of how far the seller has got. Real progress
 * + drill-in lands in P6.C011–015; here we just prove the queue exists and
 * is correctly scoped.
 */
export default async function FieldRepHomePage() {
  const rep = await requireFieldRep();

  const rows = await db
    .select({
      seller: sellers,
      sellerEmail: users.email,
      sellerName: users.name,
    })
    .from(sellers)
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(sellers.onboardedByUserId, rep.id), isNull(sellers.deletedAt)))
    .orderBy(desc(sellers.createdAt));

  return (
    <div>
      <div className="mb-10 flex items-end justify-between gap-6">
        <div>
          <p className="text-label text-stone mb-2 uppercase tracking-[2px]">Your pipeline</p>
          <h1 className="font-serif text-h1">Onboardings</h1>
        </div>
        <Button asChild size="md">
          <Link href="/field-rep/onboard/new">Start a new onboarding</Link>
        </Button>
      </div>

      {rows.length === 0 ? (
        <EmptyState />
      ) : (
        <ul className="border-mist divide-mist bg-paper divide-y rounded-card border">
          {rows.map(({ seller, sellerEmail, sellerName }) => {
            const status = describeStatus(seller);
            return (
              <li
                key={seller.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
              >
                <div className="min-w-0">
                  <p className="text-body text-ink truncate">
                    {sellerName ?? seller.businessName ?? "(no name yet)"}
                  </p>
                  <p className="text-caption text-stone truncate">{sellerEmail ?? "—"}</p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge tone={status.tone}>{status.label}</Badge>
                  <Link
                    href={`/field-rep/onboard/${seller.id}`}
                    className="text-body-sm text-ink underline-offset-4 hover:underline"
                  >
                    Open
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="border-mist bg-paper rounded-card border p-10 text-center">
      <h2 className="font-serif text-h3 mb-2">Nothing to pick up yet.</h2>
      <p className="text-body text-stone mb-6">
        Start a new seller's journey — phone, name, email is enough. They confirm Aadhaar themselves
        on their own device.
      </p>
      <Button asChild size="md">
        <Link href="/field-rep/onboard/new">Start a new onboarding</Link>
      </Button>
    </div>
  );
}

function describeStatus(seller: typeof sellers.$inferSelect): {
  label: string;
  tone: "neutral" | "sage" | "amber";
} {
  if (seller.onboardingCompletedAt) return { label: "Complete", tone: "sage" };
  if (seller.bankAccountId) return { label: "Bank verified", tone: "sage" };
  if (seller.aadhaarVerified || seller.panVerified)
    return { label: "Identity done", tone: "amber" };
  if (seller.businessName) return { label: "Business done", tone: "amber" };
  return { label: "Just started", tone: "neutral" };
}
