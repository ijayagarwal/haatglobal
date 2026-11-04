"use server";

/**
 * Product Server Actions — draft creation + photo pipeline.
 *
 * Photo upload is a three-step round-trip:
 *   1) requestProductPhotoUpload({productId, fileName, mediaType, size})
 *      → server validates, owns the product, mints a signed upload URL,
 *        returns it to the client.
 *   2) Client PUTs the file straight to Supabase Storage at that URL —
 *      bytes never round-trip through our Server Action body.
 *   3) recordProductPhoto({productId, path, mediaType, bytes})
 *      → server inserts a product_media row, sets isPrimary on the first
 *        photo, returns the public URL + new media id for optimistic UI.
 *
 * removeProductPhoto and reorderProductPhotos finish the toolkit.
 *
 * Ownership is verified on every action: the product must belong to the
 * caller's seller row. Cross-seller IDs return ok:false rather than 403
 * so the client doesn't learn whether a foreign product id exists.
 */

import { and, asc, eq } from "drizzle-orm";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { productMedia, products, sellers } from "@/lib/db/schema";
import { isOwnedProductPhotoPath } from "@/lib/storage/path-guard";
import {
  createProductPhotoUploadTicket,
  deleteProductPhoto,
  productPhotoPublicUrl,
} from "@/lib/storage/products";
import { normalizeImageUrl } from "./image-url";
import {
  MAX_PRODUCT_PHOTOS,
  recordProductPhotoSchema,
  removeProductPhotoSchema,
  reorderProductPhotosSchema,
  requestProductPhotoUploadSchema,
} from "./product-schemas";

export type RequestUploadResult =
  | {
      ok: true;
      signedUrl: string;
      path: string;
      publicUrl: string;
      token: string;
    }
  | { ok: false; message: string };

export type RecordPhotoResult =
  | {
      ok: true;
      mediaId: string;
      publicUrl: string;
      isPrimary: boolean;
      /** Storage path of the new row — the client keys reorder/remove on it. */
      path?: string;
    }
  | { ok: false; message: string };

export type SimpleResult = { ok: true } | { ok: false; message: string };

async function loadOwnedProduct(productId: string) {
  const profile = await requireSeller("/seller");
  const [row] = await db
    .select({
      productId: products.id,
      sellerId: sellers.id,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(eq(products.id, productId), eq(sellers.userId, profile.id)))
    .limit(1);
  return row;
}

/**
 * Create an empty draft product for the current seller and return its id.
 * Used as the first step of the AI Listing Creator (P2.C061) and by the
 * "manual entry" path. Always status='draft'.
 */
export async function createDraftProduct(): Promise<
  { ok: true; productId: string } | { ok: false; message: string }
> {
  const profile = await requireSeller("/seller");
  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) return { ok: false, message: "Seller profile not found." };

  const [created] = await db
    .insert(products)
    .values({
      sellerId: seller.id,
      status: "draft",
      titleEn: "Untitled draft",
    })
    .returning({ id: products.id });

  return { ok: true, productId: created.id };
}

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

export async function requestProductPhotoUpload(input: {
  productId: string;
  fileName: string;
  mediaType: string;
  fileSizeBytes: number;
}): Promise<RequestUploadResult> {
  const parsed = requestProductPhotoUploadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid request." };
  }

  const owned = await loadOwnedProduct(parsed.data.productId);
  if (!owned) return { ok: false, message: "Product not found." };

  const existing = await db
    .select({ id: productMedia.id })
    .from(productMedia)
    .where(eq(productMedia.productId, owned.productId));
  if (existing.length >= 10) {
    return { ok: false, message: "Up to 10 photos per product." };
  }

  try {
    const ticket = await createProductPhotoUploadTicket({
      sellerId: owned.sellerId,
      productId: owned.productId,
      fileName: parsed.data.fileName,
      mediaType: parsed.data.mediaType,
      bytes: parsed.data.fileSizeBytes,
    });
    return { ok: true, ...ticket };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : "Could not start upload.",
    };
  }
}

export async function recordProductPhoto(input: {
  productId: string;
  path: string;
  mediaType: string;
  bytes: number;
  alt?: string;
}): Promise<RecordPhotoResult> {
  const parsed = recordProductPhotoSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const owned = await loadOwnedProduct(parsed.data.productId);
  if (!owned) return { ok: false, message: "Product not found." };

  // P6.C059 — path-traversal + cross-product spoof guard. The
  // upload ticket mints paths shaped {sellerId}/{productId}/...;
  // recordProductPhoto is the trust boundary where the client
  // hands a path back to us. isOwnedProductPhotoPath rejects
  // anything not anchored to the owned (seller, product) pair.
  // Defense in depth even though loadOwnedProduct already
  // verifies the product is the caller's.
  if (!isOwnedProductPhotoPath(parsed.data.path, owned.sellerId, owned.productId)) {
    return { ok: false, message: "Invalid upload path." };
  }

  // Lock position to (max position + 1); first photo becomes the hero.
  const ordered = await db
    .select({ id: productMedia.id, position: productMedia.position })
    .from(productMedia)
    .where(eq(productMedia.productId, owned.productId))
    .orderBy(asc(productMedia.position));
  const nextPosition = ordered.length === 0 ? 0 : (ordered[ordered.length - 1].position ?? 0) + 1;
  const isPrimary = ordered.length === 0;

  const [created] = await db
    .insert(productMedia)
    .values({
      productId: owned.productId,
      type: "image",
      storagePath: parsed.data.path,
      url: productPhotoPublicUrl(parsed.data.path),
      alt: parsed.data.alt ?? null,
      bytes: parsed.data.bytes,
      // qualityScore stays null — Phase 1.5 introduces image AI (per user
      // direction); MVP stores photos as-is.
      isPrimary,
      position: nextPosition,
    })
    .returning({ id: productMedia.id });

  return {
    ok: true,
    mediaId: created.id,
    publicUrl: productPhotoPublicUrl(parsed.data.path),
    isPrimary,
  };
}

/**
 * Attach an image the seller hosts somewhere else, by link.
 *
 * Some sellers already have their catalogue on their own site or a CDN and
 * would rather paste links than re-upload every file. The row is a normal
 * product_media row so hero/reorder/remove all work unchanged — the only
 * difference is `storagePath`, which gets an `external/{uuid}` sentinel
 * because that column is NOT NULL and keys the remove/reorder maps. Nothing
 * is written to our storage bucket, and the best-effort delete on removal
 * simply no-ops for these.
 */
export async function addProductPhotoByUrl(input: {
  productId: string;
  url: string;
  alt?: string;
}): Promise<RecordPhotoResult> {
  const owned = await loadOwnedProduct(input.productId);
  if (!owned) return { ok: false, message: "Product not found." };

  const normalized = normalizeImageUrl(input.url ?? "");
  if (!normalized.ok) return { ok: false, message: normalized.message };

  const existing = await db
    .select({ id: productMedia.id, url: productMedia.url, position: productMedia.position })
    .from(productMedia)
    .where(eq(productMedia.productId, owned.productId))
    .orderBy(asc(productMedia.position));

  if (existing.length >= MAX_PRODUCT_PHOTOS) {
    return { ok: false, message: `Up to ${MAX_PRODUCT_PHOTOS} photos — remove one first.` };
  }
  if (existing.some((m) => m.url === normalized.url)) {
    return { ok: false, message: "That image is already on this listing." };
  }

  const nextPosition =
    existing.length === 0 ? 0 : (existing[existing.length - 1].position ?? 0) + 1;
  const isPrimary = existing.length === 0;

  const [created] = await db
    .insert(productMedia)
    .values({
      productId: owned.productId,
      type: "image",
      // Sentinel: not a bucket path, and unique per row so the path-keyed
      // reorder/remove maps keep working.
      storagePath: `external/${crypto.randomUUID()}`,
      url: normalized.url,
      alt: input.alt?.trim() || null,
      isPrimary,
      position: nextPosition,
    })
    .returning({ id: productMedia.id, storagePath: productMedia.storagePath });

  return {
    ok: true,
    mediaId: created.id,
    publicUrl: normalized.url,
    isPrimary,
    path: created.storagePath,
  };
}

export async function removeProductPhotoAction(input: {
  productId: string;
  path: string;
}): Promise<SimpleResult> {
  const parsed = removeProductPhotoSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const owned = await loadOwnedProduct(parsed.data.productId);
  if (!owned) return { ok: false, message: "Product not found." };

  const [target] = await db
    .select({ id: productMedia.id, isPrimary: productMedia.isPrimary })
    .from(productMedia)
    .where(
      and(
        eq(productMedia.productId, owned.productId),
        eq(productMedia.storagePath, parsed.data.path),
      ),
    )
    .limit(1);
  if (!target) return { ok: false, message: "Photo not found." };

  // Best-effort storage delete — orphans are tracked for the P6 cleanup
  // sweep so a transient storage failure can't strand the row.
  try {
    await deleteProductPhoto(parsed.data.path);
  } catch {
    // intentional: row removal is the source of truth.
  }

  await db.delete(productMedia).where(eq(productMedia.id, target.id));

  // If the deleted photo was the hero, promote the next one.
  if (target.isPrimary) {
    const [next] = await db
      .select({ id: productMedia.id })
      .from(productMedia)
      .where(eq(productMedia.productId, owned.productId))
      .orderBy(asc(productMedia.position))
      .limit(1);
    if (next) {
      await db.update(productMedia).set({ isPrimary: true }).where(eq(productMedia.id, next.id));
    }
  }

  return { ok: true };
}

export async function reorderProductPhotos(input: {
  productId: string;
  paths: string[];
}): Promise<SimpleResult> {
  const parsed = reorderProductPhotosSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const owned = await loadOwnedProduct(parsed.data.productId);
  if (!owned) return { ok: false, message: "Product not found." };

  const rows = await db
    .select({ id: productMedia.id, path: productMedia.storagePath })
    .from(productMedia)
    .where(eq(productMedia.productId, owned.productId));

  // Build a path → id map; reject if the client's list is missing rows or
  // includes paths we don't own. Strict validation prevents the seller from
  // creating gaps or promoting someone else's path.
  const byPath = new Map(rows.map((r) => [r.path, r.id]));
  if (parsed.data.paths.length !== rows.length) {
    return { ok: false, message: "Photo list is out of date — refresh and try again." };
  }
  for (const p of parsed.data.paths) {
    if (!byPath.has(p)) {
      return { ok: false, message: "Photo list is out of date — refresh and try again." };
    }
  }

  for (let i = 0; i < parsed.data.paths.length; i++) {
    const path = parsed.data.paths[i];
    const id = byPath.get(path);
    if (!id) continue;
    await db
      .update(productMedia)
      .set({ position: i, isPrimary: i === 0 })
      .where(eq(productMedia.id, id));
  }

  return { ok: true };
}
