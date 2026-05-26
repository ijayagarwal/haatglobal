import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata = { title: "Payouts" };

export default function SellerPayoutsPage() {
  return (
    <div>
      <h1 className="font-serif text-h1 mb-6">Payouts</h1>
      <Card>
        <EmptyState
          title="Payouts land here, always in INR."
          description="You sell in USD/EUR/GBP/AED; we settle to your Indian bank account. Pending amounts, history, FX, and FIRC docs show up here once orders flow. (Escrow + RazorpayX in Phase 4.)"
        />
      </Card>
    </div>
  );
}
