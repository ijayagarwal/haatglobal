"use server";

/**
 * Wishlist server actions (P3.C027).
 *
 *   toggleWishlistItem(productId)  → adds or removes from the buyer's wishlist
 *                                    depending on current state. Idempotent.
 *   removeWishlistItem(productId)  → explicit remove for the /account/wishlist
 *                                    surface.
 *
 * Both require an authenticated profile. Anonymous callers get a typed
 * `unauthenticated` result — the UI surfaces a "Sign in to save" toast +
 * link to /login. We never silently swallow a write for an unauthed user;
 * tracking would be a quiet lie.
 *
 * `lib/db/schema/wishlists.ts` puts a unique index on (wishlistId, productId)
 * so concurrent toggle clicks are race-safe — the second insert collapses to
 * a "already saved" return rather than a row duplication.
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getProfile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { products, wishlistItems, wishlists } from "@/lib/db/schema";
import { captureException } from "@/lib/observability/capture";

const inputSchema = z.object({ productId: z.string().uuid() });

export type ToggleResult =
  | { ok: true; saved: boolean }
  | { ok: false; reason: "unauthenticated" | "invalid" | "unavailable" | "error" };

export async function toggleWishlistItem(input: unknown): Promise<ToggleResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const profile = await getProfile();
  if (!profile) return { ok: false, reason: "unauthenticated" };

  // Product must exist + be published — never let a buyer "save" a draft.
  const [product] = await db
    .select({ id: products.id, status: products.status })
    .from(products)
    .where(eq(products.id, parsed.data.productId))
    .limit(1);
  if (!product || product.status !== "published") {
    return { ok: false, reason: "unavailable" };
  }

  try {
    const wishlistId = await ensureWishlist(profile.id);
    const [existing] = await db
      .select({ id: wishlistItems.id })
      .from(wishlistItems)
      .where(
        and(
          eq(wishlistItems.wishlistId, wishlistId),
          eq(wishlistItems.productId, parsed.data.productId),
        ),
      )
      .limit(1);

    if (existing) {
      await db.delete(wishlistItems).where(eq(wishlistItems.id, existing.id));
      revalidatePath("/account/wishlist");
      return { ok: true, saved: false };
    }

    await db
      .insert(wishlistItems)
      .values({ wishlistId, productId: parsed.data.productId })
      .onConflictDoNothing({
        target: [wishlistItems.wishlistId, wishlistItems.productId],
      });
    revalidatePath("/account/wishlist");
    return { ok: true, saved: true };
  } catch (err) {
    captureException(err, {
      tags: { area: "wishlist", action: "toggleWishlistItem" },
      extra: { userId: profile.id, productId: parsed.data.productId },
    });
    return { ok: false, reason: "error" };
  }
}

export async function removeWishlistItem(input: unknown): Promise<ToggleResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const profile = await getProfile();
  if (!profile) return { ok: false, reason: "unauthenticated" };

  try {
    const [wishlist] = await db
      .select({ id: wishlists.id })
      .from(wishlists)
      .where(eq(wishlists.userId, profile.id))
      .limit(1);
    if (!wishlist) return { ok: true, saved: false };

    await db
      .delete(wishlistItems)
      .where(
        and(
          eq(wishlistItems.wishlistId, wishlist.id),
          eq(wishlistItems.productId, parsed.data.productId),
        ),
      );
    revalidatePath("/account/wishlist");
    return { ok: true, saved: false };
  } catch (err) {
    captureException(err, {
      tags: { area: "wishlist", action: "removeWishlistItem" },
      extra: { userId: profile.id, productId: parsed.data.productId },
    });
    return { ok: false, reason: "error" };
  }
}

async function ensureWishlist(userId: string): Promise<string> {
  const [created] = await db
    .insert(wishlists)
    .values({ userId })
    .onConflictDoNothing({ target: wishlists.userId })
    .returning({ id: wishlists.id });
  if (created) return created.id;
  const [existing] = await db
    .select({ id: wishlists.id })
    .from(wishlists)
    .where(eq(wishlists.userId, userId))
    .limit(1);
  if (!existing) throw new Error("wishlist row missing after upsert");
  return existing.id;
}
