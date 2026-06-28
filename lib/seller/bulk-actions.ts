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
import { categories, type NewProduct, products, sellers } from "@/lib/db/schema";
import { track } from "@/lib/observability/analytics";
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

  const toInsert: NewProduct[] = [];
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
    toInsert.push({
      sellerId: seller.id,
      status: "draft",
      titleEn: d.title,
      descriptionEn: d.description,
      hsCode: d.hsCode,
      weightG: d.weightG,
      // Dimension columns are integers; CSVs may carry a stray decimal.
      lengthCm: Math.round(d.lengthCm),
      widthCm: Math.round(d.widthCm),
      heightCm: Math.round(d.heightCm),
      // Stored in paise — the seller enters whole rupees in the sheet.
      basePriceInr: d.priceInr * 100,
      categoryId: useSlug,
      customCategory: useSlug ? null : (d.customCategory ?? null),
      madeToOrder,
      stockQty: madeToOrder ? null : (d.stockQty ?? null),
      // A claimed GI region; the brass stamp still waits on admin verification.
      giTagRegion: d.giRegion ?? null,
    });
  }

  if (toInsert.length > 0) {
    await db.insert(products).values(toInsert);
  }

  track({
    event: "listings_bulk_created",
    distinctId: profile.id,
    properties: { created: toInsert.length, failed: failed.length },
  });

  return { ok: true, created: toInsert.length, failed };
}
