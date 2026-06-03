import { and, asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SellerBusinessForm } from "@/components/seller/SellerBusinessForm";
import { requireFieldRep } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { categories, sellers } from "@/lib/db/schema";
import { repSaveBusinessBasics } from "@/lib/field-rep/actions";

export const metadata = { title: "Business basics — Rep mode" };

type Params = Promise<{ sellerId: string }>;

/**
 * /field-rep/onboard/[sellerId]/business — Plan P6.C012.
 *
 * Rep-mode business basics. The rep types on the seller's behalf.
 * Same Zod schema as the self-onboarding step, same form
 * component — only the action and the redirect target differ.
 *
 * Scope: 404 if the seller isn't owned by this rep.
 */
export default async function RepBusinessStepPage({ params }: { params: Params }) {
  const rep = await requireFieldRep();
  const { sellerId } = await params;

  const [seller] = await db
    .select()
    .from(sellers)
    .where(and(eq(sellers.id, sellerId), eq(sellers.onboardedByUserId, rep.id)))
    .limit(1);
  if (!seller) notFound();

  const categoryRows = await db
    .select({ slug: categories.slug, nameEn: categories.nameEn })
    .from(categories)
    .where(eq(categories.active, true))
    .orderBy(asc(categories.position));

  return (
    <div>
      <p className="text-label text-stone mb-6 uppercase tracking-[2px]">
        <Link
          href={`/field-rep/onboard/${sellerId}`}
          className="underline-offset-4 hover:underline"
        >
          ← Onboarding
        </Link>
        <span className="text-madder ms-3 normal-case">Rep mode — saves are audit-logged.</span>
      </p>

      <SellerBusinessForm
        categories={categoryRows}
        defaults={{
          businessName: seller.businessName,
          businessType: seller.businessType,
          city: seller.city,
          state: seller.state,
          pincode: seller.pincode,
          categoryPrimary: seller.categoryPrimary,
          languagesSpoken: seller.languagesSpoken,
        }}
        action={repSaveBusinessBasics}
        hiddenFields={{ sellerId }}
      />
    </div>
  );
}
