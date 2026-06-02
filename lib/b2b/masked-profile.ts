/**
 * Masked-profile shaping — Plan P5.C019.
 *
 * Sellers see a deliberately partial view of the B2B buyer's
 * profile when they receive an RFQ:
 *   • country (so they can think about lead times + shipping)
 *   • typicalQuantityBand (so they price + commit honestly)
 *   • target markets (so they confirm reach)
 *   • a country-level hash slug so they can reference the buyer
 *     across multiple RFQs without ever knowing the name
 *
 * What the seller does NOT see until the buyer accepts a quote:
 *   • businessName
 *   • registrationNumber
 *   • website (often gives the name away)
 *   • businessEmail
 *   • buyer's personal name / haat user-id
 *
 * Pure functions live here; the server-only orchestrator that
 * actually loads from the DB sits next to the RFQ matcher (lands
 * in P5.C026-030). Unit tests cover the masking shape.
 */

import type { B2BProfile, B2BSourcingInterests } from "@/lib/db/schema";

export type MaskedB2BProfile = {
  /** Stable opaque handle — a function of (b2bProfileId, country)
   *  so two RFQs from the same buyer look like the same buyer to
   *  the seller, without leaking the identity. */
  handle: string;
  country: string;
  /** Whether the profile has finished the wizard. Sellers can
   *  weight effort accordingly. */
  onboardingComplete: boolean;
  /** Whether the business email is verified. Unverified profiles
   *  hint at low intent. */
  verified: boolean;
  /** Sourcing interests — safe to share. */
  sourcing: {
    categories: string[];
    typicalQuantityBand: B2BSourcingInterests["typicalQuantityBand"] | null;
    targetMarkets: string[];
  };
};

/**
 * Build the masked view sellers see pre-quote-accept.
 *
 * Pure: same input → same output. The handle is FNV-1a over
 * `${profileId}::${country}` rendered as base36 + slice — short,
 * collision-resistant enough for handles, no crypto dependency.
 */
export function maskB2BProfile(profile: {
  id: string;
  country: string;
  businessEmailVerifiedAt: Date | null;
  onboardingCompletedAt: Date | null;
  sourcingInterests: B2BSourcingInterests | null;
}): MaskedB2BProfile {
  return {
    handle: stableHandle(`${profile.id}::${profile.country}`),
    country: profile.country,
    onboardingComplete: profile.onboardingCompletedAt !== null,
    verified: profile.businessEmailVerifiedAt !== null,
    sourcing: {
      categories: profile.sourcingInterests?.categories ?? [],
      typicalQuantityBand: profile.sourcingInterests?.typicalQuantityBand ?? null,
      targetMarkets: profile.sourcingInterests?.targetMarkets ?? [],
    },
  };
}

/**
 * Full profile — returned only when the seller's quote has been
 * accepted on a specific RFQ. The orchestrator checks that
 * authorisation upstream; this just shapes the payload.
 */
export type RevealedB2BProfile = MaskedB2BProfile & {
  businessName: string;
  registrationNumber: string | null;
  website: string | null;
  businessEmail: string;
};

export function revealB2BProfile(profile: B2BProfile): RevealedB2BProfile {
  const masked = maskB2BProfile({
    id: profile.id,
    country: profile.country,
    businessEmailVerifiedAt: profile.businessEmailVerifiedAt,
    onboardingCompletedAt: profile.onboardingCompletedAt,
    sourcingInterests: profile.sourcingInterests,
  });
  return {
    ...masked,
    businessName: profile.businessName,
    registrationNumber: profile.registrationNumber,
    website: profile.website,
    businessEmail: profile.businessEmail,
  };
}

/** FNV-1a 32-bit over a UTF-8 string → 8-char base36 slug. */
export function stableHandle(input: string): string {
  let hash = 0x811c_9dc5; // FNV offset basis
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    // 32-bit FNV prime mul, kept in 32 bits via the >>> 0 fold.
    hash = Math.imul(hash, 0x0100_0193) >>> 0;
  }
  return `B-${hash.toString(36).padStart(7, "0").slice(0, 8).toUpperCase()}`;
}
