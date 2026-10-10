"use server";

/**
 * Listings-management server actions: archive, unarchive, duplicate.
 *
 * Ownership is enforced by joining products → sellers → current session
 * the same way the photo + listing actions do. Cross-seller IDs return
 * a redirect to /seller/listings with no leak.
 *
 * Archive flips status='archived' but leaves the slug in place — the
 * row stays addressable for audit + un-archive. Public /products/{slug}
 * already filters on status='published', so archiving immediately makes
 * the listing 404 to buyers.
 *
 * Duplicate clones the editorial copy and pricing, NOT the AI metadata
 * or embedding (those get re-derived when the new draft gets generated).
 * Photos and variants are not copied at MVP — the seller is starting
 * a fresh draft, just pre-filled.
 */

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { productMedia, products, sellers } from "@/lib/db/schema";
import { deleteProductPhoto } from "@/lib/storage/products";
import { recordProductEvent } from "./audit";

async function loadOwned(productId: string) {
  const profile = await requireSeller("/seller/listings");
  const [row] = await db
    .select({
      productId: products.id,
      titleEn: products.titleEn,
      descriptionEn: products.descriptionEn,
      hsCode: products.hsCode,
      weightG: products.weightG,
      weightValue: products.weightValue,
      weightUnit: products.weightUnit,
      lengthCm: products.lengthCm,
      widthCm: products.widthCm,
      heightCm: products.heightCm,
      dimensionUnit: products.dimensionUnit,
      basePriceInr: products.basePriceInr,
      sellerPriceInr: products.sellerPriceInr,
      categoryId: products.categoryId,
      sellerId: sellers.id,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(eq(products.id, productId), eq(sellers.userId, profile.id)))
    .limit(1);
  return { profile, row };
}

/**
 * Archive a product. Returns the seller to /seller/listings.
 * Idempotent: archiving an already-archived listing is a no-op.
 */
export async function archiveProduct(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  if (!productId) redirect("/seller/listings");
  const { profile, row } = await loadOwned(productId);
  if (!row) redirect("/seller/listings");

  await db.update(products).set({ status: "archived" }).where(eq(products.id, row.productId));

  await recordProductEvent({
    actorId: profile.id,
    productId: row.productId,
    action: "product.archived",
  }).catch((e) => console.error("audit log failed for product.archived", e));

  redirect("/seller/listings?status=archived");
}

/**
 * Unarchive returns a listing to draft so the seller can edit + republish.
 * We deliberately don't auto-republish because the catalogue may have
 * shifted (price band, restricted-goods rules) in the interim.
 */
export async function unarchiveProduct(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  if (!productId) redirect("/seller/listings");
  const { profile, row } = await loadOwned(productId);
  if (!row) redirect("/seller/listings");

  await db
    .update(products)
    .set({ status: "draft", publishedAt: null })
    .where(eq(products.id, row.productId));

  await recordProductEvent({
    actorId: profile.id,
    productId: row.productId,
    action: "product.unarchived",
  }).catch((e) => console.error("audit log failed for product.unarchived", e));

  redirect("/seller/listings?status=draft");
}

/**
 * Permanently delete a listing.
 *
 * Hard delete is safe for order history: order_items.productId is
 * ON DELETE SET NULL and every order line carries its own snapshot
 * (title, price) — past orders keep rendering. product_media and
 * product_variants cascade with the row.
 *
 * Storage objects are removed best-effort AFTER the row delete — an
 * orphaned photo in the bucket is harmless; a product row pointing at
 * deleted photos is not. The audit event is written BEFORE the delete
 * because audit rows reference the product id.
 */
export async function deleteProduct(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  if (!productId) redirect("/seller/listings");
  const { profile, row } = await loadOwned(productId);
  if (!row) redirect("/seller/listings");

  const media = await db
    .select({ storagePath: productMedia.storagePath })
    .from(productMedia)
    .where(eq(productMedia.productId, row.productId));

  await recordProductEvent({
    actorId: profile.id,
    productId: row.productId,
    action: "product.deleted",
    payload: { titleEn: row.titleEn },
  }).catch((e) => console.error("audit log failed for product.deleted", e));

  await db.delete(products).where(eq(products.id, row.productId));

  for (const m of media) {
    try {
      await deleteProductPhoto(m.storagePath);
    } catch (e) {
      console.error("storage cleanup failed after product delete", m.storagePath, e);
    }
  }

  redirect("/seller/listings");
}

/**
 * Duplicate clones core editorial fields into a fresh draft. New row gets
 * a new id + slug=null + status='draft' + publishedAt=null. The AI
 * metadata, embedding, photos, and variants are NOT copied — those get
 * re-derived in the Quick flow's regen step.
 */
export async function duplicateProduct(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  if (!productId) redirect("/seller/listings");
  const { profile, row } = await loadOwned(productId);
  if (!row) redirect("/seller/listings");

  const newId = randomUUID();
  await db.insert(products).values({
    id: newId,
    sellerId: row.sellerId,
    status: "draft",
    titleEn: row.titleEn ? `${row.titleEn} (copy)` : "Untitled draft",
    descriptionEn: row.descriptionEn,
    hsCode: row.hsCode,
    weightG: row.weightG,
    weightValue: row.weightValue,
    weightUnit: row.weightUnit,
    lengthCm: row.lengthCm,
    widthCm: row.widthCm,
    heightCm: row.heightCm,
    dimensionUnit: row.dimensionUnit,
    // Both prices travel together (lib/pricing/markup.ts).
    basePriceInr: row.basePriceInr,
    sellerPriceInr: row.sellerPriceInr,
    categoryId: row.categoryId,
  });

  await recordProductEvent({
    actorId: profile.id,
    productId: newId,
    action: "product.duplicated",
    payload: { sourceProductId: row.productId },
  }).catch((e) => console.error("audit log failed for product.duplicated", e));

  redirect(`/seller/listings/new/quick/${newId}/review`);
}
