"use server";

/**
 * Bulk-listing Server Action.
 *
 * Takes the parsed CSV records the seller previewed and creates one DRAFT
 * product per valid row. The server is the source of truth: it reloads the
 * active category slugs and re-validates every row with the shared schema,
 * so a stale client preview can't smuggle in a bad slug or skip a rule.
 *
 * Drafts only — publishing each listing still runs the normal review flow
 * (photos, admin approval, restricted-goods scan). Ownership is implicit:
 * rows are inserted against the caller's own seller row.
 */

import { eq } from "drizzle-orm";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import {
  categories,
  type NewProduct,
  productMedia,
  products,
  productVariants,
  sellers,
} from "@/lib/db/schema";
import { track } from "@/lib/observability/analytics";
import { listPriceFromSellerPrice } from "@/lib/pricing/markup";
import { currentMarkupBps } from "@/lib/settings";
import { MAX_BULK_ROWS, validateBulkRecords } from "./bulk-listing";

export type BulkCreateResult =
  | {
      ok: true;
      created: number;
      failed: Array<{ rowNumber: number; title: string; errors: string[] }>;
    }
  | { ok: false; message: string };

export async function bulkCreateListings(
  records: Array<Record<string, string>>,
): Promise<BulkCreateResult> {
  const profile = await requireSeller("/seller/listings/bulk");
  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) return { ok: false, message: "Seller profile not found." };

  if (!Array.isArray(records) || records.length === 0) {
    return { ok: false, message: "No rows to import." };
  }
  if (records.length > MAX_BULK_ROWS) {
    return { ok: false, message: `Import up to ${MAX_BULK_ROWS} products at a time.` };
  }

  // Authoritative slug set — never trust the client's idea of the taxonomy.
  const catRows = await db
    .select({ slug: categories.slug, id: categories.id })
    .from(categories)
    .where(eq(categories.active, true));
  const slugToId = new Map(catRows.map((c) => [c.slug, c.id]));
  const validSlugs = new Set(slugToId.keys());

  const validated = validateBulkRecords(records, validSlugs);
  const markupBps = await currentMarkupBps();

  const toInsert: NewProduct[] = [];
  // Sizes per insert index — variants are created after the products insert
  // returns ids (RETURNING preserves VALUES order on Postgres).
  const sizesPerInsert: Array<Array<{ s: string; qty: number }>> = [];
  // External image links per insert index, same ordering contract.
  const imageUrlsPerInsert: string[][] = [];
  const failed: Array<{ rowNumber: number; title: string; errors: string[] }> = [];

  for (const row of validated) {
    if (!row.ok || !row.data) {
      failed.push({
        rowNumber: row.rowNumber,
        title: row.title || "(untitled)",
        errors: row.errors.map((e) => e.message),
      });
      continue;
    }
    const d = row.data;
    const useSlug = d.categorySlug ? (slugToId.get(d.categorySlug) ?? null) : null;
    const madeToOrder = d.availability === "made_to_order";
    const hasSizes = d.sizes.length > 0;
    // Wholesale: bulk_only implies rfq (a wholesale-only piece sells only via
    // quote). Mirror rfqColumns() in listing-publish so bulk + single agree.
    const rfqOn = d.rfqEnabled || d.bulkOnly;
    toInsert.push({
      sellerId: seller.id,
      status: "draft",
      titleEn: d.title,
      descriptionEn: d.description,
      hsCode: d.hsCode,
      // Shipping grams + cm are derived in the row schema; the as-entered
      // value and units are kept for display (lib/listing/measurements.ts).
      weightG: d.weightG,
      weightValue: d.weightValue,
      weightUnit: d.weightUnit,
      lengthCm: d.lengthCm,
      widthCm: d.widthCm,
      heightCm: d.heightCm,
      dimensionUnit: d.dimensionUnit,
      // The sheet's price is the SELLER'S price in whole rupees; the buyer's
      // list price adds haat's margin (lib/pricing/markup.ts).
      sellerPriceInr: d.priceInr * 100,
      basePriceInr: listPriceFromSellerPrice(d.priceInr * 100, markupBps),
      categoryId: useSlug,
      customCategory: useSlug ? null : (d.customCategory ?? null),
      subcategorySlug: useSlug ? (d.subcategorySlug ?? null) : null,
      madeToOrder,
      // Sized rows carry stock per variant, not on the product row.
      stockQty: madeToOrder || hasSizes ? null : (d.stockQty ?? null),
      // A claimed GI region; the brass stamp still waits on admin verification.
      giTagRegion: d.giRegion ?? null,
      // Wholesale / RFQ + private note.
      rfqEnabled: rfqOn,
      rfqMinQty: rfqOn ? (d.rfqMinQty ?? null) : null,
      bulkOnly: d.bulkOnly,
      sellerNote: d.sellerNote ?? null,
    });
    sizesPerInsert.push(hasSizes ? d.sizes.map((s) => ({ s, qty: d.stockQty ?? 0 })) : []);
    imageUrlsPerInsert.push(d.imageUrls.urls);
  }

  if (toInsert.length > 0) {
    const created = await db.insert(products).values(toInsert).returning({ id: products.id });
    // One variant per size — stock_qty in the sheet is PER SIZE (documented
    // in the template + uploader), matching how sellers count inventory.
    const variantRows = created.flatMap((p, i) =>
      sizesPerInsert[i].map((entry, position) => ({
        productId: p.id,
        label: `Size: ${entry.s}`,
        attributes: { size: entry.s },
        stock: entry.qty,
        available: true,
        position,
      })),
    );
    if (variantRows.length > 0) {
      await db.insert(productVariants).values(variantRows);
    }

    // External image links → product_media rows. Same shape the editor's
    // paste-a-link path writes: an `external/` sentinel storage path (the
    // column is NOT NULL and keys reorder/remove), the real URL in `url`.
    // First link is the hero. A CSV can't carry files, so this is the only
    // way a bulk row lands with photos already attached.
    const mediaRows = created.flatMap((p, i) =>
      imageUrlsPerInsert[i].map((url, position) => ({
        productId: p.id,
        type: "image" as const,
        storagePath: `external/${crypto.randomUUID()}`,
        url,
        isPrimary: position === 0,
        position,
      })),
    );
    if (mediaRows.length > 0) {
      await db.insert(productMedia).values(mediaRows);
    }
  }

  track({
    event: "listings_bulk_created",
    distinctId: profile.id,
    properties: { created: toInsert.length, failed: failed.length },
  });

  return { ok: true, created: toInsert.length, failed };
}
