"use server";

/**
 * AI Listing Creator generation action.
 *
 * Routes through the LLM provider seam (Sonnet 4.6 by default — "balanced"
 * tier). Loads the draft + photos + category + seller name, calls Claude
 * with the full listing prompt, validates the JSON against the Zod schema,
 * and persists every field the schema has a place for. The few generated
 * values that don't have a first-class column (search tags, the USD price
 * band, the category confidence) land in products.ai_metadata so the
 * review page can render them and Phase 3 search can use them.
 *
 * USD → INR: the AI gives a USD band; we anchor base_price_inr to the
 * minimum of that band using a fixed FX constant for MVP (real FX lands at
 * P3.C034). The seller can always edit the price on the review page —
 * this is the starting point, not the final word.
 *
 * Restricted goods: if the flag comes back true, status flips to "review"
 * (instead of staying "draft") and the publish CTA on the review page
 * disables. The reason is appended to flagged_reasons so admin sees it.
 */

import { and, asc, eq } from "drizzle-orm";
import { getLlmProvider } from "@/lib/ai";
import { buildListingPrompt } from "@/lib/ai/prompts/listing";
import { listingOutputSchema } from "@/lib/ai/schemas/listing";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { categories, productMedia, products, sellers, users } from "@/lib/db/schema";
import { recomputeAndPersistErs } from "@/lib/listing/export-readiness-write";
import { toCm } from "@/lib/listing/measurements";
import { productPriceColumns } from "./pricing";

const USD_INR = 83; // BACKLOG: replace with lib/fx/rates (P3.C034)
const MODEL_NAME = "claude-sonnet-4-6"; // mirrors the "balanced" tier route

export type GenerateListingResult =
  | { ok: true; restricted: boolean; elapsedMs: number }
  | { ok: false; message: string };

export async function generateListing(productId: string): Promise<GenerateListingResult> {
  const profile = await requireSeller(`/seller/listings/new/quick/${productId}/generate`);

  const [row] = await db
    .select({
      productId: products.id,
      sellerId: sellers.id,
      sellerBusinessName: sellers.businessName,
      description: products.descriptionEn,
      categoryId: products.categoryId,
      categorySlug: categories.slug,
      categoryNameEn: categories.nameEn,
      categoryDescriptionEn: categories.descriptionEn,
      userName: users.name,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(products.id, productId), eq(sellers.userId, profile.id)))
    .limit(1);

  if (!row) return { ok: false, message: "Product not found." };
  if (!row.description || row.description.trim().length < 12) {
    return { ok: false, message: "Add a description first." };
  }

  const photos = await db
    .select({ url: productMedia.url, storagePath: productMedia.storagePath })
    .from(productMedia)
    .where(eq(productMedia.productId, row.productId))
    .orderBy(asc(productMedia.position));
  const photoUrls = photos.map((p) => p.url).filter((u): u is string => Boolean(u));

  const { system, user } = buildListingPrompt({
    category: row.categorySlug
      ? {
          slug: row.categorySlug,
          nameEn: row.categoryNameEn ?? row.categorySlug,
          descriptionEn: row.categoryDescriptionEn,
        }
      : null,
    description: row.description,
    photoUrls: photoUrls.length > 0 ? photoUrls : undefined,
    sellerName: row.userName ?? row.sellerBusinessName ?? undefined,
  });

  const started = Date.now();
  const llm = getLlmProvider();
  let out: import("zod").z.infer<typeof listingOutputSchema>;
  try {
    const result = await llm.completeJson({
      tier: "balanced",
      system,
      user,
      schema: listingOutputSchema,
      maxTokens: 4000,
    });
    out = result.data;
  } catch (e) {
    return {
      ok: false,
      message:
        e instanceof Error
          ? `Generation failed: ${e.message}`
          : "Generation service didn't respond.",
    };
  }
  const elapsedMs = Date.now() - started;

  // Anchor INR price to the USD band's min, rounded to ₹50 for tidiness,
  // then store in paise (×100) — products.basePriceInr is paise-denominated
  // (lib/seller/metrics.ts comment), the conversion happens here at the
  // write boundary so the rest of the stack reads a single unit.
  // The suggestion is the SELLER'S price (what they'd receive); the buyer's
  // list price is derived with haat's margin, exactly as a typed price is.
  const basePriceInrRupees = Math.round((out.suggestedPriceBandUsd.minUsd * USD_INR) / 50) * 50;
  const prices = await productPriceColumns(basePriceInrRupees);

  await db
    .update(products)
    .set({
      titleEn: out.titleEn,
      descriptionEn: out.descriptionEn,
      hsCode: out.suggestedHsCode,
      // AI estimates in grams and cm; the seller corrects them (in any unit)
      // on the review step. Dimensions keep their decimals now.
      weightG: out.suggestedWeightG,
      weightValue: out.suggestedWeightG,
      weightUnit: "g",
      lengthCm: Math.max(0.1, toCm(out.suggestedDimsCm.lengthCm, "cm")),
      widthCm: Math.max(0.1, toCm(out.suggestedDimsCm.widthCm, "cm")),
      heightCm: Math.max(0.1, toCm(out.suggestedDimsCm.heightCm, "cm")),
      dimensionUnit: "cm",
      ...prices,
      restrictedGoodsFlag: out.restrictedGoodsFlag,
      flaggedReasons:
        out.restrictedGoodsFlag && out.restrictedGoodsReason ? [out.restrictedGoodsReason] : null,
      // Held for review when restricted, otherwise stays as draft until publish.
      status: out.restrictedGoodsFlag ? "review" : "draft",
      aiMetadata: {
        searchTags: out.searchTags,
        categoryConfidence: out.categoryConfidence,
        priceMinUsd: out.suggestedPriceBandUsd.minUsd,
        priceMaxUsd: out.suggestedPriceBandUsd.maxUsd,
        generatedAt: new Date().toISOString(),
        model: MODEL_NAME,
        elapsedMs,
      },
    })
    .where(eq(products.id, row.productId));

  // Recompute ERS now that the new fields are in place. Fire-and-forget at
  // the user-facing level — failures are logged but never block.
  try {
    await recomputeAndPersistErs(row.productId);
  } catch (e) {
    console.error("ERS recompute failed after generation", e);
  }

  return { ok: true, restricted: out.restrictedGoodsFlag, elapsedMs };
}
