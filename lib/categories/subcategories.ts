/**
 * Subcategory taxonomy — the shelf inside each live category.
 *
 * Static config (like lib/categories/live.ts) so it's importable anywhere:
 * the seller editor's picker, publish validation, the buyer category page's
 * filter chips, and the Google Merchant feed all read this one map.
 *
 * Google Shopping compliance drives two fields:
 *   • googleCategory — the official google_product_category path for the
 *     feed (omitted where no honest node exists; Google auto-categorises).
 *   • requiresSize — apparel-type shelves where Merchant Center requires a
 *     size on every offer. Publish refuses a listing on such a shelf until
 *     it has at least one size variant; the feed then emits one offer per
 *     size with an item_group_id.
 *
 * Pure + client-safe.
 */

export type SubcategoryGender = "male" | "female" | "unisex";

export type Subcategory = {
  slug: string;
  label: string;
  /** Official google_product_category path; omit to let Google auto-assign. */
  googleCategory?: string;
  /** Merchant Center apparel rule: every offer needs a size. */
  requiresSize?: boolean;
  /** Feed g:gender for apparel shelves. */
  gender?: SubcategoryGender;
  /** Feed g:age_group for apparel shelves (defaults to "adult"). */
  ageGroup?: "adult" | "kids";
};

export const SUBCATEGORIES: Record<string, Subcategory[]> = {
  apparel: [
    {
      slug: "mens-fashion",
      label: "Men's fashion",
      googleCategory: "Apparel & Accessories > Clothing",
      requiresSize: true,
      gender: "male",
    },
    {
      slug: "womens-fashion",
      label: "Women's fashion",
      googleCategory: "Apparel & Accessories > Clothing",
      requiresSize: true,
      gender: "female",
    },
    {
      slug: "kids-fashion",
      label: "Kids",
      googleCategory: "Apparel & Accessories > Clothing",
      requiresSize: true,
      gender: "unisex",
      ageGroup: "kids",
    },
  ],
  "handwoven-textiles": [
    {
      slug: "sarees",
      label: "Sarees",
      googleCategory:
        "Apparel & Accessories > Clothing > Traditional & Ceremonial Clothing > Saris & Lehengas",
      gender: "female",
    },
    {
      slug: "dupattas-stoles",
      label: "Dupattas & stoles",
      googleCategory: "Apparel & Accessories > Clothing Accessories > Scarves & Shawls",
    },
    {
      slug: "home-textiles",
      label: "Home textiles",
      googleCategory: "Home & Garden > Linens & Bedding",
    },
    {
      slug: "fabric-by-metre",
      label: "Fabric by the metre",
      googleCategory:
        "Arts & Entertainment > Hobbies & Creative Arts > Arts & Crafts > Art & Crafting Materials > Textiles > Fabric",
    },
  ],
  jewellery: [
    {
      slug: "necklaces",
      label: "Necklaces",
      googleCategory: "Apparel & Accessories > Jewelry > Necklaces",
    },
    {
      slug: "earrings",
      label: "Earrings",
      googleCategory: "Apparel & Accessories > Jewelry > Earrings",
    },
    { slug: "rings", label: "Rings", googleCategory: "Apparel & Accessories > Jewelry > Rings" },
    {
      slug: "jewellery-sets",
      label: "Jewellery sets",
      googleCategory: "Apparel & Accessories > Jewelry > Jewelry Sets",
    },
    // No honest google_product_category node for loose stones — Google
    // auto-categorises from title/description.
    { slug: "loose-gemstones", label: "Loose gemstones" },
  ],
  "leather-bags": [
    {
      slug: "handbags",
      label: "Handbags",
      googleCategory: "Apparel & Accessories > Handbags, Wallets & Cases > Handbags",
    },
    {
      slug: "wallets-small-goods",
      label: "Wallets & small goods",
      googleCategory: "Apparel & Accessories > Handbags, Wallets & Cases > Wallets & Money Clips",
    },
    {
      slug: "belts-accessories",
      label: "Belts & accessories",
      googleCategory: "Apparel & Accessories > Clothing Accessories > Belts",
    },
  ],
};

/** The subcategory shelves for a category slug ([] when none defined). */
export function subcategoriesFor(categorySlug: string | null | undefined): Subcategory[] {
  return categorySlug ? (SUBCATEGORIES[categorySlug] ?? []) : [];
}

/** Look one up; null when the pair doesn't exist. */
export function findSubcategory(
  categorySlug: string | null | undefined,
  subcategorySlug: string | null | undefined,
): Subcategory | null {
  if (!subcategorySlug) return null;
  return subcategoriesFor(categorySlug).find((s) => s.slug === subcategorySlug) ?? null;
}

/** Does this (category, subcategory) pair demand size variants? */
export function subcategoryRequiresSize(
  categorySlug: string | null | undefined,
  subcategorySlug: string | null | undefined,
): boolean {
  return Boolean(findSubcategory(categorySlug, subcategorySlug)?.requiresSize);
}
