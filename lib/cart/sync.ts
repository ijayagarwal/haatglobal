"use server";

/**
 * Server-cart sync — makes a signed-in buyer's cart follow them across
 * devices (the missing half of P3.C041).
 *
 *   • syncCart(localItems) — called once on mount: merges the device-local
 *     cart into the user's server cart (carts + cart_items), persists the
 *     result, and returns it WITH display snapshots so the client can render
 *     immediately. Anonymous callers get null (keep the local cart).
 *   • replaceServerCart(items) — called on every subsequent change so
 *     removes / quantity edits / clears propagate. Anonymous → no-op.
 *
 * cart_items stores only (productId, variantId, quantity); display fields are
 * re-derived here from the live product row, never trusted from the client.
 */

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getProfile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { cartItems, carts, productMedia, products, productVariants } from "@/lib/db/schema";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { mergeCartItems } from "./merge";
import type { CartItem } from "./store";

const wireItemSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  quantity: z.coerce.number().int().min(1).max(99),
  // Display fields are the buyer's own snapshot — passed through for local-only
  // lines, never persisted.
  displayTitle: z.string().optional(),
  displayPhotoUrl: z.string().optional(),
  displayPriceInr: z.number().optional(),
  displaySlug: z.string().optional(),
  displayVariantLabel: z.string().optional(),
  resaleLinkId: z.string().uuid().optional(),
  sellerId: z.string().optional(),
  addedAt: z.number().optional(),
});

/** Validate + normalise client-supplied lines; drop anything malformed. */
function sanitize(items: unknown): CartItem[] {
  if (!Array.isArray(items)) return [];
  const out: CartItem[] = [];
  for (const raw of items) {
    const parsed = wireItemSchema.safeParse(raw);
    if (parsed.success) out.push({ ...parsed.data, addedAt: parsed.data.addedAt ?? Date.now() });
  }
  return out;
}

async function ensureCartId(userId: string): Promise<string> {
  const [created] = await db
    .insert(carts)
    .values({ userId })
    .onConflictDoNothing({ target: carts.userId })
    .returning({ id: carts.id });
  if (created?.id) return created.id;
  const [existing] = await db
    .select({ id: carts.id })
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);
  if (!existing?.id) throw new Error("cart row missing after upsert");
  return existing.id;
}

/** Load the server cart's lines with display snapshots from the live product. */
async function loadServerCartLines(cartId: string): Promise<CartItem[]> {
  const rows = await db
    .select({
      productId: cartItems.productId,
      variantId: cartItems.variantId,
      quantity: cartItems.quantity,
      resaleLinkId: cartItems.resaleLinkId,
      titleEn: products.titleEn,
      slug: products.slug,
      basePriceInr: products.basePriceInr,
      variantPriceDeltaInr: productVariants.priceDeltaInr,
      sellerId: products.sellerId,
      variantLabel: productVariants.label,
      mediaUrl: productMedia.url,
      mediaPath: productMedia.storagePath,
    })
    .from(cartItems)
    .leftJoin(products, eq(products.id, cartItems.productId))
    .leftJoin(productVariants, eq(productVariants.id, cartItems.variantId))
    .leftJoin(
      productMedia,
      and(eq(productMedia.productId, cartItems.productId), eq(productMedia.isPrimary, true)),
    )
    .where(eq(cartItems.cartId, cartId));

  return rows
    .filter((r) => r.titleEn !== null) // product still exists
    .map((r) => ({
      productId: r.productId,
      variantId: r.variantId ?? undefined,
      quantity: r.quantity,
      sellerId: r.sellerId ?? undefined,
      displayTitle: r.titleEn ?? undefined,
      displaySlug: r.slug ?? undefined,
      // Snapshot only (the drawer); /cart and checkout always reprice. Now
      // includes the variant's price difference, which it used to drop.
      displayPriceInr:
        r.basePriceInr !== null ? r.basePriceInr + (r.variantPriceDeltaInr ?? 0) : undefined,
      resaleLinkId: r.resaleLinkId ?? undefined,
      displayPhotoUrl: r.mediaUrl ?? (r.mediaPath ? productPhotoPublicUrl(r.mediaPath) : undefined),
      displayVariantLabel: r.variantLabel ?? undefined,
      addedAt: Date.now(),
    }));
}

/** Overwrite the server cart's lines with `items` (the canonical client set). */
async function persistCart(cartId: string, items: CartItem[]): Promise<void> {
  await db.delete(cartItems).where(eq(cartItems.cartId, cartId));
  if (items.length === 0) return;
  await db.insert(cartItems).values(
    items.map((i) => ({
      cartId,
      productId: i.productId,
      variantId: i.variantId ?? undefined,
      quantity: Math.max(1, Math.min(99, i.quantity)),
      resaleLinkId: i.resaleLinkId ?? undefined,
    })),
  );
}

export async function syncCart(localItems: unknown): Promise<CartItem[] | null> {
  const profile = await getProfile();
  if (!profile) return null; // anonymous → keep the local cart as-is

  const cartId = await ensureCartId(profile.id);
  const serverLines = await loadServerCartLines(cartId);
  const merged = mergeCartItems(sanitize(localItems), serverLines);
  await persistCart(cartId, merged);
  return merged;
}

export async function replaceServerCart(items: unknown): Promise<void> {
  const profile = await getProfile();
  if (!profile) return; // anonymous → nothing to persist server-side
  const cartId = await ensureCartId(profile.id);
  await persistCart(cartId, sanitize(items));
}

/**
 * Read the server cart WITHOUT merging or writing — the server is the source
 * of truth once a buyer is signed in and the initial merge has run. The
 * client calls this when a tab regains focus so a cart edited on another
 * device (add AND remove) reflects here. Anonymous → null (keep local).
 */
export async function pullServerCart(): Promise<CartItem[] | null> {
  const profile = await getProfile();
  if (!profile) return null;
  const cartId = await ensureCartId(profile.id);
  return loadServerCartLines(cartId);
}
