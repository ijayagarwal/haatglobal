import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata = { title: "Listings" };

export default function SellerListingsPage() {
  return (
    <div>
      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="font-serif text-h1">Listings</h1>
        <Button asChild size="sm">
          <Link href="/seller/listings/new">Add product</Link>
        </Button>
      </div>
      <Card>
        <EmptyState
          title="Your first listing is one upload away."
          description="Snap a few photos, write a sentence or two — our AI turns it into an export-ready listing in under a minute. (AI Listing Creator ships in Phase 2.)"
          action={
            <Button asChild>
              <Link href="/seller/listings/new">Add your first product</Link>
            </Button>
          }
        />
      </Card>
    </div>
  );
}
