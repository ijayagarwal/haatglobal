/**
 * What a buyer should be shown as the maker of a product.
 *
 * The rule is business name first, personal name only as a fallback. Every
 * read site used to inline `users.name ?? businessName`, which had the
 * precedence backwards: a seller who registered as "Neelkanth Handlooms" was
 * shown to buyers under the owner's personal name instead of the shop they
 * chose to trade as. That is both wrong commercially and a small privacy
 * leak — a personal name published on a storefront the seller never asked to
 * put it on.
 *
 * It lives in one function because it was inlined in twenty places and drifted
 * accordingly. Everything that renders a maker label reads it from here.
 */

/** Shown when a seller has neither a business name nor a personal name. */
export const ANONYMOUS_SELLER_LABEL = "Artisan";

export type SellerNameParts = {
  /** sellers.business_name — the trading name, and the one buyers should see. */
  businessName?: string | null;
  /** users.name — the owner's personal name. Fallback only. */
  personalName?: string | null;
};

function clean(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Buyer-facing maker label. Falls back through business name → personal name
 * → "Artisan", so it always returns something renderable.
 */
export function sellerDisplayName(parts: SellerNameParts): string {
  return clean(parts.businessName) ?? clean(parts.personalName) ?? ANONYMOUS_SELLER_LABEL;
}

/**
 * Same precedence, but returns null rather than a placeholder when the seller
 * has no name at all. For callers that want to omit the label entirely
 * instead of printing "Artisan" — schema.org `brand`, for one, where a
 * placeholder would be a fabricated value.
 */
export function sellerDisplayNameOrNull(parts: SellerNameParts): string | null {
  return clean(parts.businessName) ?? clean(parts.personalName);
}
