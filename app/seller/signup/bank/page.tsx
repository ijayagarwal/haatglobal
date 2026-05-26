import { StepPlaceholder } from "@/components/seller/StepPlaceholder";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Bank account" };

export default async function BankStepPage() {
  await requireUser("/seller/signup/bank");
  return (
    <StepPlaceholder
      title="Where should we send your payouts?"
      description="IFSC + account number, verified by a penny-drop. You always receive payouts in INR. (Penny-drop wires up in Phase 2 — P2.C026.)"
      backHref="/seller/signup/gst"
      nextHref="/account"
      nextLabel="Finish →"
    />
  );
}
