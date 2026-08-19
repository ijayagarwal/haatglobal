/**
 * Single source of truth for company + contact details surfaced anywhere
 * user-facing (footer, legal, about, contact, OG, email frames, sitemap).
 *
 * When the brand registers a different domain, or when contact details
 * change, this is the only file to edit. Pages and emails read from here.
 *
 * `brandName` (haat) is the trade name customers see. `legalName` (Ganges)
 * is the contracting party in Terms / Privacy. Both intentionally separate
 * so we can ship draft legal stubs without overloading the brand voice.
 */

export const siteInfo = {
  brandName: "haat",
  legalName: "Ganges",
  legalNameLong: "Ganges (a sole proprietorship, India)",

  domain: "haatglobal.com",
  url: "https://haatglobal.com",

  email: "jay@ganges.world",
  // Outbound sender for platform mail (welcome, orders, etc.). The
  // authoritative value is env.EMAIL_FROM, which providers.ts reads; this
  // mirrors it for any display/reference use.
  emailFromHeader: "haat <namaste@haatglobal.com>",
  phone: "+91 95096 12425",
  phoneTel: "+919509612425",

  address: {
    line1: "Near Pink Square Mall",
    city: "Jaipur",
    state: "Rajasthan",
    country: "India",
    full: "Near Pink Square Mall, Jaipur, Rajasthan, India",
  },

  founder: {
    name: "Jay Agarwal",
    role: "Founder",
  },

  // Emitted as Organization.foundingDate. Schema.org wants ISO 8601; a
  // year-month is valid and is as precise as this needs to be.
  foundingDate: "2026-01",

  // Used on /legal pages — the "last updated" stamp visible to readers and
  // also the date shown in the draft banner. Bump when copy changes.
  legalDraftedOn: "2026-05-29",

  social: {
    // Public profiles — surfaced in the footer and as Organization `sameAs`
    // (links the brand entity to its social presence for search engines).
    instagram: "https://instagram.com/gangesofficial" as string | null,
    linkedin: "https://linkedin.com/company/gangesofficial" as string | null,
  },

  /**
   * Data Protection Officer contact — Plan P6.C054.
   *
   * Per DPDP §10 (India) and GDPR Article 37 (EU), the DPO is the
   * named human a data subject can reach to exercise their rights
   * (access, erasure, rectification, portability). MVP routes
   * everything to the founder; a formal DPO appointment is a
   * post-launch decision.
   */
  dpo: {
    name: "Jay Agarwal",
    email: "privacy@ganges.world",
  },
} as const;

export type SiteInfo = typeof siteInfo;
