import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata = { title: "Analytics" };

export default function SellerAnalyticsPage() {
  return (
    <div>
      <h1 className="font-serif text-h1 mb-6">Analytics</h1>
      <Card>
        <EmptyState
          title="Insights arrive with your first views."
          description="Views, conversions, GMV, top products, on-time delivery, and refund rate — once there's data to show. (Seller analytics in Phase 5.)"
        />
      </Card>
    </div>
  );
}
