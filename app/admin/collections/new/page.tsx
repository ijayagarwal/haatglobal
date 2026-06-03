import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { requireAdmin } from "@/lib/auth/session";
import { NewCollectionForm } from "./NewCollectionForm";

export const metadata = {
  title: "New collection — Admin",
  robots: { index: false, follow: false },
};

/**
 * /admin/collections/new — Plan P6.C016.
 *
 * Just the seed details (name + optional kicker). The full editor
 * lands at /admin/collections/[id] once the slug has been minted.
 */
export default async function NewCollectionPage() {
  await requireAdmin("/admin/collections/new");

  return (
    <div>
      <Link
        href="/admin/collections"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Collections
      </Link>
      <header className="mb-6">
        <h1 className="font-serif text-h1">New collection</h1>
        <p className="text-body text-stone mt-2 max-w-prose">
          Start with the name. We'll auto-derive a URL slug; you can edit everything else (intro,
          hero, schedule, featured flag, products) on the next screen.
        </p>
      </header>
      <Card>
        <NewCollectionForm />
      </Card>
    </div>
  );
}
