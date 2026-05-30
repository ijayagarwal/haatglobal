import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { products, sellers } from "@/lib/db/schema";

/**
 * Quick-flow shell: gates every step to the seller who owns the draft.
 *
 * The product row is loaded here on the server with a strict join against
 * sellers + the current session — a foreign productId returns notFound,
 * the same response as a typo'd URL, so we don't leak draft existence
 * across sellers.
 */
export default async function QuickFlowLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ productId: string }>;
}) {
  const { productId } = await params;
  const profile = await requireSeller(`/seller/listings/new/quick/${productId}`);

  const [row] = await db
    .select({ id: products.id })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(eq(products.id, productId), eq(sellers.userId, profile.id)))
    .limit(1);

  if (!row) notFound();

  return <div className="max-w-2xl">{children}</div>;
}
