import { StepPlaceholder } from "@/components/seller/StepPlaceholder";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "GST & IEC" };

export default async function GstStepPage() {
  await requireUser("/seller/signup/gst");
  return (
    <StepPlaceholder
      title="GST & IEC (optional)"
      description="Adding GST + IEC unlocks haat verified and export features. You can skip and add them later. (Verification wires up in Phase 2 — P2.C021.)"
      backHref="/seller/signup/identity"
      nextHref="/seller/signup/bank"
    />
  );
}
