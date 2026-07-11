import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { SellerBusinessForm } from "@/components/seller/SellerBusinessForm";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { categories, sellers } from "@/lib/db/schema";
import { saveBusinessBasics } from "@/lib/seller/actions";
import { ensureSellerSetup, isSellerOnboarded } from "@/lib/seller/onboarding";

export const metadata = { title: "Business basics" };

export default async function BusinessStepPage() {
  // Gate + upgrade: Google-OAuth sellers land here as 'buyer' from the
  // callback; ensureSellerSetup promotes them and creates the sellers row.
  const profile = await requireUser("/seller/signup/business");
  await ensureSellerSetup(profile.id);

  const [seller, categoryRows] = await Promise.all([
    db.select().from(sellers).where(eq(sellers.userId, profile.id)).limit(1),
    db
      .select({ slug: categories.slug, nameEn: categories.nameEn })
      .from(categories)
      .where(eq(categories.active, true))
      .orderBy(asc(categories.position)),
  ]);

  const current = seller[0];
  // An onboarded seller (completed or admin-approved) belongs on the
  // dashboard, never back in this form — reached here only by a stale
  // bookmark / direct link, since the entry redirect already handles it.
  if (current && isSellerOnboarded(current)) redirect("/seller");

  return (
    <SellerBusinessForm
      categories={categoryRows}
      defaults={{
        businessName: current?.businessName,
        businessType: current?.businessType,
        city: current?.city,
        state: current?.state,
        pincode: current?.pincode,
        categoryPrimary: current?.categoryPrimary,
        languagesSpoken: current?.languagesSpoken,
        shipsInternationally: current?.shipsInternationally,
        socialLinks: current?.socialLinks,
        otherPlatforms: current?.otherPlatforms,
      }}
      action={saveBusinessBasics}
    />
  );
}
