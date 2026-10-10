import "server-only";

/**
 * Page-level ownership gate for the listing wizard. The save actions each
 * verify ownership; the pages that READ a draft must too, or any seller
 * holding another seller's product id could open their draft.
 */

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { products, sellers } from "@/lib/db/schema";

export async function requireOwnedProduct(productId: string, nextPath: string): Promise<void> {
  const profile = await requireSeller(nextPath);
  const [row] = await db
    .select({ id: products.id })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(eq(products.id, productId), eq(sellers.userId, profile.id)))
    .limit(1);
  if (!row) redirect("/seller/listings");
}
