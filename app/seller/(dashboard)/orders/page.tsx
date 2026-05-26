import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata = { title: "Orders" };

export default function SellerOrdersPage() {
  return (
    <div>
      <h1 className="font-serif text-h1 mb-6">Orders</h1>
      <Card>
        <EmptyState
          title="No orders yet — that's about to change."
          description="When a buyer places an order, you'll pack, print a label, and ship — all from here. Order fulfilment wires up in Phase 4."
        />
      </Card>
    </div>
  );
}
