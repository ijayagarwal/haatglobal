import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { requireFieldRep } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers, users } from "@/lib/db/schema";

type Params = Promise<{ sellerId: string }>;

export const metadata = { title: "Onboarding" };

/**
 * Per-seller drill-in for the rep. Skeleton view at MVP: shows the
 * seller's seed details + step-by-step status. The full rep-driven
 * continuation flow (rep clicks through the same forms with target=seller)
 * lands in P6.C011–015.
 *
 * Scope: only sellers where onboardedByUserId === rep.id render. Any other
 * id 404s — no cross-rep info leak.
 */
export default async function FieldRepSellerPage({ params }: { params: Params }) {
  const rep = await requireFieldRep();
  const { sellerId } = await params;

  const [row] = await db
    .select({
      seller: sellers,
      sellerEmail: users.email,
      sellerName: users.name,
      sellerPhone: users.phone,
    })
    .from(sellers)
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(sellers.id, sellerId), eq(sellers.onboardedByUserId, rep.id)))
    .limit(1);

  if (!row) notFound();
  const { seller, sellerEmail, sellerName, sellerPhone } = row;

  const steps = [
    { label: "Account", done: true },
    { label: "Business", done: Boolean(seller.businessName && seller.pincode) },
    { label: "Identity", done: seller.aadhaarVerified || seller.panVerified },
    { label: "GST / IEC", done: seller.gstVerified || seller.iecVerified },
    { label: "Bank", done: Boolean(seller.bankAccountId) },
    { label: "Complete", done: Boolean(seller.onboardingCompletedAt) },
  ];

  return (
    <div>
      <p className="text-label text-stone mb-2 uppercase tracking-[2px]">
        <Link href="/field-rep" className="underline-offset-4 hover:underline">
          ← Pipeline
        </Link>
      </p>
      <h1 className="font-serif text-h1 mb-1">{sellerName ?? "(no name)"}</h1>
      <p className="text-body text-stone mb-10">
        {sellerEmail} ·{" "}
        <span className="font-mono">
          {sellerPhone
            ? `${"*".repeat(Math.max(0, sellerPhone.length - 4))}${sellerPhone.slice(-4)}`
            : "no phone"}
        </span>
      </p>

      <div className="border-mist bg-paper rounded-card border p-5">
        <h2 className="text-label text-stone mb-4 uppercase tracking-[2px]">Status</h2>
        <ul className="flex flex-col gap-2">
          {steps.map((s) => (
            <li key={s.label} className="flex items-center justify-between">
              <span className="text-body text-ink">{s.label}</span>
              <Badge tone={s.done ? "sage" : "neutral"}>{s.done ? "Done" : "Pending"}</Badge>
            </li>
          ))}
        </ul>
      </div>

      <p className="text-caption text-stone mt-6 max-w-prose">
        Continuing this seller's onboarding step-by-step from inside this view lands in P6.C011–015.
        For the skeleton, the architectural guarantees that matter (audit logging, Aadhaar phone
        guard) are already enforced server-side.
      </p>
    </div>
  );
}
