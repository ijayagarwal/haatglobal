"use server";

/**
 * Variant + inventory server actions for the listing editor.
 *
 * The seller edits variants as flat rows (option type, option value, SKU,
 * price difference in rupees, stock, availability). Each row becomes one
 * product_variants record:
 *
 *   attributes    = { [axisName.toLowerCase()]: axisValue }  — feeds the
 *                   buyer-side <VariantSelector /> chip axes untouched.
 *   label         = "Size: M" — what the cart line + order line shows.
 *   sellerPriceDeltaInr = the seller's difference, rupees × 100 (paise).
 *   priceDeltaInr       = the buyer-facing difference — the seller's
 *                         difference with haat's margin applied, same
 *                         relationship as products.sellerPriceInr →
 *                         products.basePriceInr (lib/pricing/markup.ts).
 *
 * saveProductVariants is replace-all per product: rows the seller removed
 * are deleted, rows with ids are updated, new rows inserted, positions
 * follow the submitted order. One transaction so a half-saved variant set
 * can't strand the buyer-side resolver.
 */

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { products, productVariants, sellers } from "@/lib/db/schema";
import { currentMarkupBps } from "@/lib/settings";
import { variantDeltaColumns } from "./pricing";

const variantRowSchema = z.object({
  id: z.string().uuid().optional(),
  axisName: z.string().trim().min(1, "Option type is required.").max(24),
  axisValue: z.string().trim().min(1, "Option value is required.").max(48),
  sku: z.string().trim().max(64).optional(),
  priceDeltaRupees: z.coerce
    .number()
    .int("Whole rupees only.")
    .min(-1_000_000)
    .max(1_000_000)
    .default(0),
  stock: z.coerce.number().int("Whole units only.").min(0).max(1_000_000).default(0),
  available: z.boolean().default(true),
});

const saveVariantsSchema = z.object({
  productId: z.string().uuid(),
  variants: z.array(variantRowSchema).max(50, "Up to 50 variants per product."),
});

export type VariantRowInput = z.infer<typeof variantRowSchema>;

export type SaveVariantsResult =
  | { ok: true; count: number }
  | { ok: false; message: string; rowErrors?: Record<number, string> };

async function loadOwnedProduct(productId: string) {
  const profile = await requireSeller("/seller/listings");
  const [row] = await db
    .select({ productId: products.id })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(eq(products.id, productId), eq(sellers.userId, profile.id)))
    .limit(1);
  return row;
}

export async function saveProductVariants(input: {
  productId: string;
  variants: VariantRowInput[];
}): Promise<SaveVariantsResult> {
  const parsed = saveVariantsSchema.safeParse(input);
  if (!parsed.success) {
    const rowErrors: Record<number, string> = {};
    for (const issue of parsed.error.issues) {
      // Path shape: ["variants", index, field]
      if (issue.path[0] === "variants" && typeof issue.path[1] === "number") {
        if (!rowErrors[issue.path[1]]) rowErrors[issue.path[1]] = issue.message;
      }
    }
    return {
      ok: false,
      message: "Check the highlighted rows.",
      rowErrors,
    };
  }

  const owned = await loadOwnedProduct(parsed.data.productId);
  if (!owned) return { ok: false, message: "Product not found." };

  const rows = parsed.data.variants;
  const keptIds = rows.map((r) => r.id).filter((id): id is string => Boolean(id));
  const markupBps = await currentMarkupBps();

  await db.transaction(async (tx) => {
    // Remove variants the seller deleted in the editor.
    const existing = await tx
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(eq(productVariants.productId, owned.productId));
    const toDelete = existing.map((e) => e.id).filter((id) => !keptIds.includes(id));
    if (toDelete.length > 0) {
      await tx.delete(productVariants).where(inArray(productVariants.id, toDelete));
    }

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const values = {
        sku: r.sku && r.sku.length > 0 ? r.sku : null,
        label: `${r.axisName}: ${r.axisValue}`,
        attributes: { [r.axisName.toLowerCase()]: r.axisValue },
        ...(await variantDeltaColumns(r.priceDeltaRupees, markupBps)),
        stock: r.stock,
        available: r.available,
        position: i,
      };
      if (r.id) {
        await tx
          .update(productVariants)
          .set(values)
          .where(and(eq(productVariants.id, r.id), eq(productVariants.productId, owned.productId)));
      } else {
        await tx.insert(productVariants).values({ productId: owned.productId, ...values });
      }
    }
  });

  return { ok: true, count: rows.length };
}

export type VariantEditorRow = {
  id: string;
  axisName: string;
  axisValue: string;
  sku: string;
  priceDeltaRupees: number;
  stock: number;
  available: boolean;
};

/** Load existing variants in the editor's flat-row shape. */
export async function loadVariantEditorRows(productId: string): Promise<VariantEditorRow[]> {
  const owned = await loadOwnedProduct(productId);
  if (!owned) return [];
  const rows = await db
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, owned.productId))
    .orderBy(productVariants.position);

  return rows.map((v) => {
    const firstAxis = v.attributes ? Object.entries(v.attributes)[0] : null;
    return {
      id: v.id,
      axisName: firstAxis ? capitalise(firstAxis[0]) : "Option",
      axisValue: firstAxis ? firstAxis[1] : (v.label ?? ""),
      sku: v.sku ?? "",
      // The seller edits THEIR difference; legacy rows without one carry the
      // seller's figure in priceDeltaInr (see effectiveSellerPrice).
      priceDeltaRupees: Math.round((v.sellerPriceDeltaInr ?? v.priceDeltaInr ?? 0) / 100),
      stock: v.stock,
      available: v.available,
    };
  });
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
