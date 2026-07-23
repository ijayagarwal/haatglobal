"use server";

/**
 * AI Listing Creator Server Actions (P2.C061-070).
 *
 *   chooseQuickListingMethod  → creates a draft product, redirects into the
 *                               Quick flow at the photos step.
 *   chooseDetailedListingMethod → creates a draft product, redirects into a
 *                               manual-entry flow (lands in P2.C081 listings).
 *   saveProductDescription    → writes description_en to the draft.
 *   saveProductCategory       → writes category_id to the draft.
 *   suggestProductCategory    → calls Claude (fast tier) with photos + text
 *                               and returns a suggested slug + confidence.
 *
 * All actions verify ownership: the calling user must be the seller who
 * owns the product. Foreign IDs return ok:false rather than 403 — same
 * pattern as the photo actions.
 */

import { and, asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getLlmProvider } from "@/lib/ai";
import { buildCategorySuggestionPrompt } from "@/lib/ai/prompts/category-suggestion";
import { buildCategorySuggestionSchema } from "@/lib/ai/schemas/category-suggestion";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { categories, productMedia, products, sellers } from "@/lib/db/schema";
import { resolveCustomCategory } from "./custom-category";
import { AI_LISTING_UNDER_MAINTENANCE } from "./listing-maintenance";
import { CUSTOM_CATEGORY_SLUG, saveCategorySchema, saveDescriptionSchema } from "./listing-schemas";
import { createDraftProduct } from "./product-actions";

export type ListingActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
};

async function loadOwnedProduct(productId: string) {
  const profile = await requireSeller("/seller/listings");
  const [row] = await db
    .select({
      productId: products.id,
      sellerId: sellers.id,
      description: products.descriptionEn,
      categoryId: products.categoryId,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(eq(products.id, productId), eq(sellers.userId, profile.id)))
    .limit(1);
  return row;
}

// ---------------------------------------------------------------------------
// Method choice
// ---------------------------------------------------------------------------

export async function chooseQuickListingMethod(): Promise<void> {
  const result = await createDraftProduct();
  if (!result.ok) throw new Error(result.message);
  // While the AI is down, a stale tab posting this action still gets a
  // working flow — the manual editor — instead of a dead generate step.
  if (AI_LISTING_UNDER_MAINTENANCE) {
    redirect(`/seller/listings/new/quick/${result.productId}/review?flow=manual`);
  }
  redirect(`/seller/listings/new/quick/${result.productId}/photos`);
}

export async function chooseDetailedListingMethod(): Promise<void> {
  const result = await createDraftProduct();
  if (!result.ok) throw new Error(result.message);
  // The review page doubles as the manual editor: photos, category, copy,
  // price, logistics fields, variants + inventory — all on one surface.
  redirect(`/seller/listings/new/quick/${result.productId}/review?flow=manual`);
}

// ---------------------------------------------------------------------------
// Save description
// ---------------------------------------------------------------------------

export async function saveProductDescription(
  _prev: ListingActionState,
  formData: FormData,
): Promise<ListingActionState> {
  const str = (k: string): string => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };

  const parsed = saveDescriptionSchema.safeParse({
    productId: str("productId"),
    description: str("description"),
  });
  if (!parsed.success) {
    const out: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!out[key]) out[key] = issue.message;
    }
    return { ok: false, fieldErrors: out };
  }

  const owned = await loadOwnedProduct(parsed.data.productId);
  if (!owned) return { ok: false, message: "Product not found." };

  await db
    .update(products)
    .set({ descriptionEn: parsed.data.description })
    .where(eq(products.id, owned.productId));

  redirect(`/seller/listings/new/quick/${owned.productId}/category`);
}

// ---------------------------------------------------------------------------
// Save category
// ---------------------------------------------------------------------------

export async function saveProductCategory(
  _prev: ListingActionState,
  formData: FormData,
): Promise<ListingActionState> {
  const str = (k: string): string => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };

  const parsed = saveCategorySchema.safeParse({
    productId: str("productId"),
    categorySlug: str("categorySlug"),
    customCategory: str("customCategory"),
  });
  if (!parsed.success) {
    const out: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!out[key]) out[key] = issue.message;
    }
    return { ok: false, fieldErrors: out };
  }

  const owned = await loadOwnedProduct(parsed.data.productId);
  if (!owned) return { ok: false, message: "Product not found." };

  // Custom category — the seller's craft isn't in the curated list. Run the
  // AI normaliser: it cleans the free-text label and, when the product
  // actually belongs under a curated category, routes it there (so it stays
  // discoverable + feed-valid). Best-effort — falls back to the raw label
  // with no curated category if the AI is down. India's catalogue is wide
  // (tech gadgets, hardware, ...); genuinely novel crafts stay custom.
  if (parsed.data.categorySlug === CUSTOM_CATEGORY_SLUG) {
    if (!parsed.data.customCategory) {
      return {
        ok: false,
        fieldErrors: { customCategory: "Name your category — e.g. Tech gadgets." },
      };
    }
    const resolved = await resolveCustomCategory(
      owned.productId,
      parsed.data.customCategory,
      owned.description,
    );
    await db
      .update(products)
      .set({
        categoryId: resolved.categoryId,
        customCategory: resolved.customCategory,
        // Routing to a curated category clears any stale shelf; the seller
        // can set one on the review step if the category wants it.
        ...(resolved.routed ? { subcategorySlug: null } : {}),
      })
      .where(eq(products.id, owned.productId));
    redirect(`/seller/listings/new/quick/${owned.productId}/generate`);
  }

  const [cat] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.slug, parsed.data.categorySlug), eq(categories.active, true)))
    .limit(1);
  if (!cat) {
    return { ok: false, fieldErrors: { categorySlug: "Category not found." } };
  }

  // Curated pick — set the id + clear any prior custom name.
  await db
    .update(products)
    .set({ categoryId: cat.id, customCategory: null })
    .where(eq(products.id, owned.productId));

  redirect(`/seller/listings/new/quick/${owned.productId}/generate`);
}

// ---------------------------------------------------------------------------
// AI category suggestion (fast tier)
// ---------------------------------------------------------------------------

export type CategorySuggestionResult =
  | {
      ok: true;
      slug: string;
      confidence: number;
      reason: string;
      elapsedMs: number;
    }
  | { ok: false; message: string };

export async function suggestProductCategory(productId: string): Promise<CategorySuggestionResult> {
  const owned = await loadOwnedProduct(productId);
  if (!owned) return { ok: false, message: "Product not found." };

  if (!owned.description || owned.description.trim().length < 10) {
    return {
      ok: false,
      message: "Add at least a short description first.",
    };
  }

  const photos = await db
    .select({ url: productMedia.url })
    .from(productMedia)
    .where(eq(productMedia.productId, owned.productId))
    .orderBy(asc(productMedia.position))
    .limit(5);
  const photoUrls = photos.map((p) => p.url).filter((u): u is string => Boolean(u));

  const catRows = await db
    .select({
      slug: categories.slug,
      nameEn: categories.nameEn,
      descriptionEn: categories.descriptionEn,
    })
    .from(categories)
    .where(eq(categories.active, true))
    .orderBy(asc(categories.position));

  if (catRows.length === 0) {
    return { ok: false, message: "No active categories found." };
  }

  const slugs = catRows.map((c) => c.slug) as [string, ...string[]];
  const schema = buildCategorySuggestionSchema(slugs);

  const { system, user } = buildCategorySuggestionPrompt({
    description: owned.description,
    categories: catRows,
    photoUrls,
  });

  const started = Date.now();
  try {
    const llm = getLlmProvider();
    const { data } = await llm.completeJson({
      tier: "fast",
      system,
      user,
      schema,
      maxTokens: 1000,
    });
    return {
      ok: true,
      slug: data.categorySlug,
      confidence: data.confidence,
      reason: data.reason,
      elapsedMs: Date.now() - started,
    };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : "Suggestion service didn't respond.",
    };
  }
}
