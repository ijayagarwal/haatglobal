import { StepPlaceholder } from "@/components/seller/StepPlaceholder";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Verify your identity" };

export default async function IdentityStepPage() {
  await requireUser("/seller/signup/identity");
  return (
    <StepPlaceholder
      title="Verify your identity"
      description="Aadhaar OTP (60 seconds) or PAN + a cancelled cheque. (Mocked KYC wires up in Phase 2 — P2.C016.)"
      backHref="/seller/signup/business"
      nextHref="/seller/signup/gst"
    />
  );
}
