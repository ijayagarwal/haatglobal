import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { b2bProfiles } from "@/lib/db/schema";

/**
 * Auth-gate everything under /b2b/(dashboard). Non-b2b users are
 * pushed to /business/register, unfinished profiles to the
 * onboarding wizard, suspended accounts to a quiet stub page.
 */
export default async function B2BDashboardLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireB2BBuyer("/b2b");
  const [b2b] = await db
    .select()
    .from(b2bProfiles)
    .where(eq(b2bProfiles.userId, profile.id))
    .limit(1);
  if (!b2b) redirect("/business/register");
  if (!b2b.onboardingCompletedAt) redirect("/business/onboarding");
  if (b2b.suspended) redirect("/b2b/suspended");

  return <>{children}</>;
}
