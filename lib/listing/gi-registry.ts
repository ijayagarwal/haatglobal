/**
 * Pure helper for the GI Registry URL — Plan P5.C094.
 *
 * The Geographical Indications Registry (Government of India) hosts
 * the authoritative record of every GI-certified product. The
 * public search endpoint is keyword-based, so we URL-encode the
 * region name and hand the user a one-click link.
 *
 * Future polish: when we ingest the actual GI registration number
 * per product, deep-link to the specific record instead of the
 * search results. Until then, the search URL is honest.
 */

const REGISTRY_SEARCH_BASE = "https://search.ipindia.gov.in/GIRPublic/";

/**
 * Build the registry URL the GI Tag popover links to. Returns
 * the base search portal when no region is supplied.
 */
export function giRegistryUrl(region: string | null | undefined): string {
  if (!region) return REGISTRY_SEARCH_BASE;
  const trimmed = region.trim();
  if (trimmed.length === 0) return REGISTRY_SEARCH_BASE;
  // The IP India portal uses GET parameters; we just append the
  // search keyword. The portal handles URL-encoded spaces fine.
  return `${REGISTRY_SEARCH_BASE}Application/Search?keyword=${encodeURIComponent(trimmed)}`;
}
