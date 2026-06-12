"use server";

/**
 * Review-step actions: saveListingEdits + publishListing.
 *
 * Both validate against saveListingEditsSchema (coerced numbers, length
 * caps, HS code regex). Save updates the row and stays on /review.
 * Publish additionally generates a unique slug from the title, stamps
 * publishedAt, flips status to "published" — UNLESS restricted_goods_flag
 * is true, in which case publishing is refused (the gate is in the
 * action, not just the UI, so a client trying to bypass the disabled
 * button still hits a server-side stop).
 *
 * Slug generation reuses the deterministic shape-then-probe pattern
 * from lib/seller/slug.ts (used by sellerStories). Linear probing is
 * fine at MVP scale; if we ever see thrashing we hash the suffix.
 *
 * Audit log + embedding job kick-off land in P2.C071 — this stretch
 * ships the visible state change.
 */

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { enqueueProductEmbedding } from "@/lib/ai/embeddings";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { products, productVariants, sellers } from "@/lib/db/schema";
import { scanCounterfeit } from "@/lib/listing/counterfeit-scan";
import { recomputeAndPersistErs } from "@/lib/listing/export-readiness-write";
import { scanRestrictedGoods } from "@/lib/listing/restricted-goods";
import { track } from "@/lib/observability/analytics";
import { firePriceDropAlerts } from "@/lib/wishlist/notify-price-drop";
import { recordProductEvent } from "./audit";
import { saveListingEditsSchema } from "./listing-schemas";
import { makeSlugCandidate } from "./slug";

export type ListingEditState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
};

function fieldErrorsFrom(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const key = String(i.path[0] ?? "form");
    if (!out[key]) out[key] = i.message;
  }
  return out;
}

async function loadOwnedProduct(productId: string) {
  const profile = await requireSeller(`/seller/listings/new/quick/${productId}/review`);
  const [row] = await db
    .select({
      productId: products.id,
      sellerId: sellers.id,
      restrictedGoodsFlag: products.restrictedGoodsFlag,
      currentSlug: products.slug,
      currentBasePriceInr: products.basePriceInr,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(eq(products.id, productId), eq(sellers.userId, profile.id)))
    .limit(1);
  return row;
}

function readEdits(formData: FormData) {
  const str = (k: string): string => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };
  const stockQtyRaw = str("stockQty");
  return saveListingEditsSchema.safeParse({
    productId: str("productId"),
    titleEn: str("titleEn"),
    descriptionEn: str("descriptionEn"),
    hsCode: str("hsCode"),
    weightG: str("weightG"),
    lengthCm: str("lengthCm"),
    widthCm: str("widthCm"),
    heightCm: str("heightCm"),
    basePriceInr: str("basePriceInr"),
    categorySlug: str("categorySlug"),
    availability: str("availability") || "stock",
    stockQty: stockQtyRaw === "" ? undefined : stockQtyRaw,
  });
}

/** Inventory columns derived from the availability radio + qty input. */
function inventoryColumns(parsed: { availability: "stock" | "made_to_order"; stockQty?: number }): {
  madeToOrder: boolean;
  stockQty: number | null;
} {
  if (parsed.availability === "made_to_order") {
    return { madeToOrder: true, stockQty: null };
  }
  return { madeToOrder: false, stockQty: parsed.stockQty ?? null };
}

/**
 * Resolve an optional category slug to its id. Returns undefined when no
 * slug was submitted (leave the column untouched), null never — a bad slug
 * is reported as a field error by the caller.
 */
async function resolveCategoryId(slug: string | undefined): Promise<string | undefined | null> {
  if (!slug) return undefined;
  const { categories } = await import("@/lib/db/schema");
  const [cat] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.slug, slug), eq(categories.active, true)))
    .limit(1);
  return cat ? cat.id : null;
}

// ---------------------------------------------------------------------------
// Save edits
// ---------------------------------------------------------------------------

export async function saveListingEdits(
  _prev: ListingEditState,
  formData: FormData,
): Promise<ListingEditState> {
  const parsed = readEdits(formData);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const owned = await loadOwnedProduct(parsed.data.productId);
  if (!owned) return { ok: false, message: "Product not found." };

  const categoryId = await resolveCategoryId(parsed.data.categorySlug);
  if (categoryId === null) {
    return { ok: false, fieldErrors: { categorySlug: "Pick a category from the list." } };
  }

  // basePriceInr is stored in paise (minor units) — the seller enters
  // rupees in the form ("Price (INR)"); we convert at the boundary so
  // the entire downstream stack (display, search, metrics) reads a
  // single unit. The form schema enforces integer rupees so this
  // multiplication is exact.
  await db
    .update(products)
    .set({
      titleEn: parsed.data.titleEn,
      descriptionEn: parsed.data.descriptionEn,
      hsCode: parsed.data.hsCode,
      weightG: parsed.data.weightG,
      lengthCm: parsed.data.lengthCm,
      widthCm: parsed.data.widthCm,
      heightCm: parsed.data.heightCm,
      basePriceInr: parsed.data.basePriceInr * 100,
      ...(categoryId ? { categoryId } : {}),
      ...inventoryColumns(parsed.data),
    })
    .where(eq(products.id, owned.productId));

  try {
    await recomputeAndPersistErs(owned.productId);
  } catch (e) {
    console.error("ERS recompute failed after save edits", e);
  }

  return { ok: true, message: "Saved." };
}

// ---------------------------------------------------------------------------
// Publish
// ---------------------------------------------------------------------------

async function nextAvailableProductSlug(candidate: string): Promise<string> {
  const base = makeSlugCandidate(candidate);
  let slug = base;
  let n = 2;
  while (n < 1000) {
    const [hit] = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.slug, slug))
      .limit(1);
    if (!hit) return slug;
    const suffix = `-${n}`;
    slug = `${base.slice(0, 60 - suffix.length)}${suffix}`;
    n += 1;
  }
  return `${base.slice(0, 50)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function publishListing(
  _prev: ListingEditState,
  formData: FormData,
): Promise<ListingEditState> {
  const profile = await requireSeller(`/seller/listings`);
  const parsed = readEdits(formData);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const owned = await loadOwnedProduct(parsed.data.productId);
  if (!owned) return { ok: false, message: "Product not found." };

  // Deterministic keyword scans on the current edits — catch anything the
  // seller may have introduced after the AI's own restricted-goods flag was
  // set. If a hit lands, persist the state and route to admin review.
  const restricted = scanRestrictedGoods({
    titleEn: parsed.data.titleEn,
    descriptionEn: parsed.data.descriptionEn,
  });
  const counterfeit = scanCounterfeit({
    titleEn: parsed.data.titleEn,
    descriptionEn: parsed.data.descriptionEn,
  });
  if (restricted.flagged || counterfeit.flagged) {
    const reasons = [...restricted.reasons, ...counterfeit.reasons];
    await db
      .update(products)
      .set({
        titleEn: parsed.data.titleEn,
        descriptionEn: parsed.data.descriptionEn,
        restrictedGoodsFlag: true,
        flaggedReasons: reasons,
        status: "review",
      })
      .where(eq(products.id, owned.productId));
    return {
      ok: false,
      message:
        "This listing matched our restricted-goods or counterfeit checks. It's now in admin review — we'll email you when it clears (usually within 24 hours).",
    };
  }

  if (owned.restrictedGoodsFlag) {
    return {
      ok: false,
      message:
        "This listing is held for a human check. We email you when it's reviewed (usually within 24 hours).",
    };
  }

  const slug =
    owned.currentSlug && owned.currentSlug.length > 0
      ? owned.currentSlug
      : await nextAvailableProductSlug(parsed.data.titleEn);

  // basePriceInr stored in paise — see comment on saveListingEdits.
  const basePriceInrPaise = parsed.data.basePriceInr * 100;

  const categoryId = await resolveCategoryId(parsed.data.categorySlug);
  if (categoryId === null) {
    return { ok: false, fieldErrors: { categorySlug: "Pick a category from the list." } };
  }

  // Inventory gate — a published listing must be buyable: made to order,
  // ready stock of at least 1, OR variants (which carry their own stock).
  const inventory = inventoryColumns(parsed.data);
  const variantCount = await db
    .select({ id: productVariants.id })
    .from(productVariants)
    .where(eq(productVariants.productId, owned.productId))
    .limit(1);
  if (variantCount.length === 0 && !inventory.madeToOrder && (inventory.stockQty ?? 0) < 1) {
    return {
      ok: false,
      fieldErrors: {
        stockQty: "Enter how many are ready to ship — or mark the piece made to order.",
      },
    };
  }

  await db
    .update(products)
    .set({
      titleEn: parsed.data.titleEn,
      descriptionEn: parsed.data.descriptionEn,
      hsCode: parsed.data.hsCode,
      weightG: parsed.data.weightG,
      lengthCm: parsed.data.lengthCm,
      widthCm: parsed.data.widthCm,
      heightCm: parsed.data.heightCm,
      basePriceInr: basePriceInrPaise,
      ...(categoryId ? { categoryId } : {}),
      ...inventory,
      slug,
      status: "published",
      publishedAt: new Date(),
    })
    .where(eq(products.id, owned.productId));

  // Audit log + embedding hook — both non-blocking from the user's POV.
  // Failures here must never break the publish; the row is the source of
  // truth. Logging an error so ops sees it is enough.
  const reqHeaders = await headers();
  try {
    await recordProductEvent({
      actorId: profile.id,
      productId: owned.productId,
      action: "product.published",
      ip: reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      userAgent: reqHeaders.get("user-agent"),
      payload: { slug, basePriceInrPaise },
    });
  } catch (e) {
    console.error("audit log failed for product.published", e);
  }
  try {
    await enqueueProductEmbedding(owned.productId);
  } catch (e) {
    console.error("embedding enqueue failed", e);
  }
  try {
    await recomputeAndPersistErs(owned.productId);
  } catch (e) {
    console.error("ERS recompute failed after publish", e);
  }

  // Price-drop alerts (P5.C067). Fire-and-forget; a publish must
  // never wait on an email fan-out. The pure detector returns
  // false for first-publish (owned.currentBasePriceInr is null),
  // so this is a no-op the first time a product goes live.
  void firePriceDropAlerts({
    productId: owned.productId,
    oldPriceInrPaise: owned.currentBasePriceInr,
    newPriceInrPaise: basePriceInrPaise,
  });

  track({
    event: "listing_published",
    distinctId: profile.id,
    properties: {
      productId: owned.productId,
      slug,
      basePriceInrPaise,
    },
  });

  redirect("/seller/listings");
}
