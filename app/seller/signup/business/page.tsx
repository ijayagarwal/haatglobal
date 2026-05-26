import { StepPlaceholder } from "@/components/seller/StepPlaceholder";
import { requireUser } from "@/lib/auth/session";
import { ensureSellerSetup } from "@/lib/seller/onboarding";

export const metadata = { title: "Business basics" };

export default async function BusinessStepPage() {
  // Gate + upgrade: Google-OAuth sellers land here as 'buyer' from the
  // callback; ensureSellerSetup promotes them and creates the sellers row.
  const profile = await requireUser("/seller/signup/business");
  await ensureSellerSetup(profile.id);

  return (
    <StepPlaceholder
      title="Tell us about your business"
      description="Business name, type, location, category, and the languages you speak. (Full form in Phase 2 — P2.C011.)"
      backHref="/seller/signup/account"
      nextHref="/seller/signup/identity"
    />
  );
}
