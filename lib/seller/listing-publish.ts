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
import { subcategoriesFor, subcategoryRequiresSize } from "@/lib/categories/subcategories";
import { findLiveSubcategory } from "@/lib/categories/subcategory-registry";
import { db } from "@/lib/db/client";
import { products, productVariants, sellers } from "@/lib/db/schema";
import { scanCounterfeit } from "@/lib/listing/counterfeit-scan";
import { recomputeAndPersistErs } from "@/lib/listing/export-readiness-write";
import {
  type DimensionUnit,
  isDimensionUnit,
  isWeightUnit,
  MAX_DIMENSION_CM,
  MAX_WEIGHT_G,
  shippingGrams,
  toCm,
  toGrams,
  type WeightUnit,
} from "@/lib/listing/measurements";
import { scanRestrictedGoods } from "@/lib/listing/restricted-goods";
import { track } from "@/lib/observability/analytics";
import { pingIndexNow } from "@/lib/seo/indexnow";
import { siteInfo } from "@/lib/site-info";
import { firePriceDropAlerts } from "@/lib/wishlist/notify-price-drop";
import { recordProductEvent } from "./audit";
import { resolveCustomCategory } from "./custom-category";
import {
  CUSTOM_CATEGORY_SLUG,
  type SaveListingEditsInput,
  saveListingEditsSchema,
} from "./listing-schemas";
import { productPriceColumns } from "./pricing";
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
      status: products.status,
      restrictedGoodsFlag: products.restrictedGoodsFlag,
      currentSlug: products.slug,
      currentBasePriceInr: products.basePriceInr,
      currentSellerPriceInr: products.sellerPriceInr,
      giTagCertified: products.giTagCertified,
      giTagRegion: products.giTagRegion,
      categoryProposalId: products.categoryProposalId,
      sellerAdminApprovedAt: sellers.adminApprovedAt,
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
    weightValue: str("weightValue"),
    weightUnit: str("weightUnit") || "g",
    length: str("length"),
    width: str("width"),
    height: str("height"),
    dimensionUnit: str("dimensionUnit") || "cm",
    basePriceInr: str("basePriceInr"),
    categorySlug: str("categorySlug"),
    customCategory: str("customCategory"),
    subcategorySlug: str("subcategorySlug"),
    sellerNote: str("sellerNote"),
    // Checkboxes only appear in the payload when ticked — presence is the
    // boolean.
    giClaimed: formData.get("giClaimed") != null,
    giRegion: str("giRegion"),
    rfqEnabled: formData.get("rfqEnabled") != null,
    rfqMinQty: str("rfqMinQty") === "" ? undefined : str("rfqMinQty"),
    bulkOnly: formData.get("bulkOnly") != null,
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

type CategoryPatch = {
  categoryId?: string | null;
  customCategory?: string | null;
  subcategorySlug?: string | null;
};

/**
 * Resolve the category picker into the columns to write.
 *   • nothing submitted  → leave all untouched.
 *   • custom sentinel     → free-text label + cleared categoryId + no shelf.
 *   • a real slug         → resolved id + cleared customCategory, plus the
 *                           subcategory shelf when submitted (validated to
 *                           belong to that category).
 * A slug that resolves to nothing is a field error the caller surfaces.
 */
async function categoryColumns(
  parsed: SaveListingEditsInput,
): Promise<{ ok: true; patch: CategoryPatch } | { ok: false; field: string; message: string }> {
  const slug = parsed.categorySlug;
  if (!slug) return { ok: true, patch: {} };
  if (slug === CUSTOM_CATEGORY_SLUG) {
    // AI normalises the free-text label and routes to a curated category
    // when the product genuinely belongs there; else keeps it custom under
    // the cleaned label. Best-effort — falls back to the raw label.
    const resolved = await resolveCustomCategory(
      parsed.productId,
      parsed.customCategory ?? "",
      parsed.descriptionEn,
    );
    return {
      ok: true,
      patch: {
        categoryId: resolved.categoryId,
        customCategory: resolved.customCategory,
        subcategorySlug: null,
      },
    };
  }
  const id = await resolveCategoryId(slug);
  if (!id) {
    return { ok: false, field: "categorySlug", message: "Pick a category from the list." };
  }
  // Validate against the LIVE shelf list (curated + admin-approved), not just
  // the static config — an approved seller-proposed shelf is a real shelf.
  if (parsed.subcategorySlug && !(await findLiveSubcategory(slug, parsed.subcategorySlug))) {
    return {
      ok: false,
      field: "subcategorySlug",
      message: "Pick a shelf that belongs to the chosen category.",
    };
  }
  return {
    ok: true,
    patch: {
      categoryId: id,
      customCategory: null,
      subcategorySlug: parsed.subcategorySlug ?? null,
    },
  };
}

/**
 * GI columns from the claim. The seller can never self-certify — only the
 * region is set here; an admin flips giTagCertified after verifying against
 * the registry (that's what lights the brass stamp). An already-verified
 * piece keeps its certification only while the appellation is unchanged;
 * editing the claimed region drops it back to pending.
 */
function giColumns(
  parsed: SaveListingEditsInput,
  owned: { giTagCertified: boolean; giTagRegion: string | null },
): { giTagRegion: string | null; giTagCertified: boolean } {
  if (!parsed.giClaimed) {
    return { giTagRegion: null, giTagCertified: false };
  }
  const region = parsed.giRegion ?? null;
  if (owned.giTagCertified && owned.giTagRegion && owned.giTagRegion === region) {
    return { giTagRegion: region, giTagCertified: true };
  }
  return { giTagRegion: region, giTagCertified: false };
}

/**
 * Bulk-RFQ columns from the opt-in toggle + minimum quantity. Bulk-only
 * implies rfqEnabled (a wholesale piece is by definition RFQ-purchasable);
 * turning RFQ off turns bulk-only off with it.
 */
function rfqColumns(parsed: SaveListingEditsInput): {
  rfqEnabled: boolean;
  rfqMinQty: number | null;
  bulkOnly: boolean;
} {
  const enabled = parsed.rfqEnabled || parsed.bulkOnly;
  if (!enabled) return { rfqEnabled: false, rfqMinQty: null, bulkOnly: false };
  return { rfqEnabled: true, rfqMinQty: parsed.rfqMinQty ?? null, bulkOnly: parsed.bulkOnly };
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

  const cat = await categoryColumns(parsed.data);
  if (!cat.ok) return { ok: false, fieldErrors: { [cat.field]: cat.message } };

  // The seller types their own price in rupees; it's stored in paise as
  // sellerPriceInr, and the buyer's list price (with haat's margin) is
  // derived alongside it so the two can never drift (lib/seller/pricing.ts).
  const prices = await productPriceColumns(parsed.data.basePriceInr);
  await db
    .update(products)
    .set({
      titleEn: parsed.data.titleEn,
      descriptionEn: parsed.data.descriptionEn,
      hsCode: parsed.data.hsCode,
      weightG: parsed.data.weightG,
      weightValue: parsed.data.weightValue,
      weightUnit: parsed.data.weightUnit,
      lengthCm: parsed.data.lengthCm,
      widthCm: parsed.data.widthCm,
      heightCm: parsed.data.heightCm,
      dimensionUnit: parsed.data.dimensionUnit,
      ...prices,
      sellerNote: parsed.data.sellerNote ?? null,
      ...cat.patch,
      ...giColumns(parsed.data, owned),
      ...rfqColumns(parsed.data),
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
// Autosave (drafts)
// ---------------------------------------------------------------------------

export type AutosaveState = { savedAt: number | null };

/**
 * Lenient background save for a DRAFT being edited. The strict Save/Publish
 * path validates every field, so a half-typed draft never persisted — and a
 * seller who navigated away lost everything they'd typed (only the photos,
 * which save on their own, survived). This writes whatever is on the form
 * right now, no min-length gates, so progress is never lost. It touches only
 * drafts, so it can never clobber a live/review listing mid-typing.
 */
export async function autosaveListingDraft(
  _prev: AutosaveState | undefined,
  formData: FormData,
): Promise<AutosaveState> {
  const str = (k: string): string => {
    const v = formData.get(k);
    return typeof v === "string" ? v.trim() : "";
  };
  const productId = str("productId");
  if (!productId) return { savedAt: null };

  const owned = await loadOwnedProduct(productId);
  // Only autosave drafts — published/review edits keep the explicit Save.
  if (!owned || owned.status !== "draft") return { savedAt: null };

  const positiveFloat = (raw: string): number | undefined => {
    if (raw === "") return undefined;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const intClamp = (raw: string, max: number): number | undefined => {
    if (raw === "") return undefined;
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n) || n < 0) return undefined;
    return Math.min(n, max);
  };

  const patch: Partial<typeof products.$inferInsert> = {};
  const title = str("titleEn");
  if (title) patch.titleEn = title.slice(0, 120);
  const desc = str("descriptionEn");
  if (desc) patch.descriptionEn = desc.slice(0, 2000);
  const hs = str("hsCode");
  if (/^[0-9]{1,8}$/.test(hs)) patch.hsCode = hs;
  // Weight + dimensions: decimals in the seller's unit, saved as typed and
  // as the canonical grams / centimetres (lib/listing/measurements.ts).
  const weightUnit = isWeightUnit(str("weightUnit")) ? (str("weightUnit") as WeightUnit) : "g";
  const wv = positiveFloat(str("weightValue"));
  if (wv !== undefined && toGrams(wv, weightUnit) <= MAX_WEIGHT_G) {
    patch.weightValue = wv;
    patch.weightUnit = weightUnit;
    patch.weightG = shippingGrams(wv, weightUnit);
  }
  const dimUnit = isDimensionUnit(str("dimensionUnit"))
    ? (str("dimensionUnit") as DimensionUnit)
    : "cm";
  let dimTouched = false;
  for (const [field, column] of [
    ["length", "lengthCm"],
    ["width", "widthCm"],
    ["height", "heightCm"],
  ] as const) {
    const v = positiveFloat(str(field));
    if (v === undefined) continue;
    const cm = toCm(v, dimUnit);
    if (cm < 0.01 || cm > MAX_DIMENSION_CM) continue;
    patch[column] = cm;
    dimTouched = true;
  }
  if (dimTouched) patch.dimensionUnit = dimUnit;
  const price = intClamp(str("basePriceInr"), 10_000_000);
  if (price !== undefined && price > 0) Object.assign(patch, await productPriceColumns(price));
  const stock = intClamp(str("stockQty"), 1_000_000);
  if (stock !== undefined) patch.stockQty = stock;
  if (str("availability") === "made_to_order") patch.madeToOrder = true;
  else if (str("availability") === "stock") patch.madeToOrder = false;
  const note = str("sellerNote");
  if (note) patch.sellerNote = note.slice(0, 1000);

  if (Object.keys(patch).length === 0) return { savedAt: null };

  await db.update(products).set(patch).where(eq(products.id, owned.productId));
  return { savedAt: Date.now() };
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

  // Admin verification gate — a new seller can prepare + save listings, but
  // can't push them live until we've verified the account. The save path
  // stays open so nothing is lost while they wait.
  if (!owned.sellerAdminApprovedAt) {
    return {
      ok: false,
      message:
        "Your shop is still under review. We verify every new seller before listings can go live — you'll be able to publish the moment we approve your account (usually within 24 hours). Keep editing and saving in the meantime.",
    };
  }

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

  // Seller price + derived list price — see comment on saveListingEdits.
  const prices = await productPriceColumns(parsed.data.basePriceInr);
  const basePriceInrPaise = prices.basePriceInr;

  const cat = await categoryColumns(parsed.data);
  if (!cat.ok) return { ok: false, fieldErrors: { [cat.field]: cat.message } };

  // Subcategory gate — when the chosen category defines shelves, a published
  // listing must sit on one (buyer filters + the Google feed's
  // google_product_category both key off it).
  const chosenCategory = parsed.data.categorySlug;
  const isCuratedCategory = Boolean(chosenCategory) && chosenCategory !== CUSTOM_CATEGORY_SLUG;
  // A seller waiting on a proposed shelf publishes anyway — the whole point
  // of the proposal flow is that our review never holds up their listing.
  // Approval backfills subcategorySlug across every product that referenced
  // the proposal.
  const awaitingShelfDecision = owned.categoryProposalId !== null;
  if (
    isCuratedCategory &&
    subcategoriesFor(chosenCategory).length > 0 &&
    !parsed.data.subcategorySlug &&
    !awaitingShelfDecision
  ) {
    return {
      ok: false,
      fieldErrors: {
        subcategorySlug: "Pick where this sits — buyers browse by shelf, and Google requires it.",
      },
    };
  }

  // Inventory gate — a published listing must be buyable: made to order,
  // ready stock of at least 1, OR variants (which carry their own stock).
  const inventory = inventoryColumns(parsed.data);
  const variantRows = await db
    .select({ id: productVariants.id, attributes: productVariants.attributes })
    .from(productVariants)
    .where(eq(productVariants.productId, owned.productId));
  if (variantRows.length === 0 && !inventory.madeToOrder && (inventory.stockQty ?? 0) < 1) {
    return {
      ok: false,
      fieldErrors: {
        stockQty: "Enter how many are ready to ship — or mark the piece made to order.",
      },
    };
  }

  // Size gate — apparel-type shelves (Men's / Women's / Kids fashion) can't
  // publish without size variants: Google Merchant requires a size on every
  // apparel offer, and a buyer can't order a dress without picking one.
  if (isCuratedCategory && subcategoryRequiresSize(chosenCategory, parsed.data.subcategorySlug)) {
    const hasSizeVariant = variantRows.some((v) => {
      const size = v.attributes?.size ?? v.attributes?.Size;
      return typeof size === "string" && size.trim().length > 0;
    });
    if (!hasSizeVariant) {
      return {
        ok: false,
        message:
          "Clothing needs sizes before it can go live. Add at least one size variant (S, M, L…) in the variants section below, then publish.",
      };
    }
  }

  await db
    .update(products)
    .set({
      titleEn: parsed.data.titleEn,
      descriptionEn: parsed.data.descriptionEn,
      hsCode: parsed.data.hsCode,
      weightG: parsed.data.weightG,
      weightValue: parsed.data.weightValue,
      weightUnit: parsed.data.weightUnit,
      lengthCm: parsed.data.lengthCm,
      widthCm: parsed.data.widthCm,
      heightCm: parsed.data.heightCm,
      dimensionUnit: parsed.data.dimensionUnit,
      ...prices,
      sellerNote: parsed.data.sellerNote ?? null,
      ...cat.patch,
      ...giColumns(parsed.data, owned),
      ...rfqColumns(parsed.data),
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

  // IndexNow — tell Bing/Yandex the new listing exists so it's crawled in
  // minutes. Fire-and-forget; no-op outside production.
  void pingIndexNow([`${siteInfo.url}/products/${slug}`]);

  redirect("/seller/listings");
}
