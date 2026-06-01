/**
 * Cookie consent — Plan P4.C078, GDPR / ePrivacy Directive.
 *
 * Three categories the buyer can toggle independently:
 *   • necessary  — always on; signed-in session, cart, currency
 *                  preference. We don't show a toggle for these;
 *                  the law allows them without consent because the
 *                  service can't run otherwise.
 *   • analytics  — Mixpanel + Langfuse traces; off by default in
 *                  the EU, on by default elsewhere (the spec calls
 *                  for IP-region-aware defaults; MVP keeps it
 *                  simple — off by default everywhere until
 *                  consent).
 *   • marketing  — Resend marketing audience, retargeting pixels
 *                  (deferred), email digest. Off by default.
 *
 * Consent is persisted as a cookie because:
 *   • signed-out buyers exist (and the cookie precedes signup)
 *   • the consent itself shapes whether downstream cookies are set
 *   • law-of-the-land: the consent record must outlive the session
 *
 * Cookie format: JSON, version-tagged so we can re-prompt when the
 * categories change. Encoded with URI escaping to survive `Set-Cookie`
 * via Next.js's `cookies()` helper.
 *
 * Pure module — no React, no Next. The banner UI sits in
 * components/shared/CookieConsentBanner.tsx and writes the cookie
 * via a thin Server Action.
 */

export const CONSENT_COOKIE_NAME = "haat_consent";
export const CONSENT_COOKIE_VERSION = 1;
export const CONSENT_COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60; // 12 months

export type ConsentRecord = {
  version: number;
  /** ISO8601 — when the buyer's choice landed. */
  decidedAt: string;
  necessary: true; // always true
  analytics: boolean;
  marketing: boolean;
};

/**
 * Parse a cookie value safely. Returns null if missing / malformed
 * (caller treats null as "no decision yet" → show banner).
 */
export function parseConsentCookie(raw: string | undefined | null): ConsentRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as Partial<ConsentRecord> & {
      version?: unknown;
    };
    if (typeof parsed.version !== "number") return null;
    if (parsed.version !== CONSENT_COOKIE_VERSION) return null;
    return {
      version: CONSENT_COOKIE_VERSION,
      decidedAt: typeof parsed.decidedAt === "string" ? parsed.decidedAt : new Date().toISOString(),
      necessary: true,
      analytics: parsed.analytics === true,
      marketing: parsed.marketing === true,
    };
  } catch {
    return null;
  }
}

/**
 * Serialise a ConsentRecord for the cookie value. URL-encoded so
 * `Set-Cookie` doesn't choke on the `{}":` characters.
 */
export function serialiseConsent(record: Omit<ConsentRecord, "version" | "necessary">): string {
  const full: ConsentRecord = {
    version: CONSENT_COOKIE_VERSION,
    necessary: true,
    analytics: record.analytics,
    marketing: record.marketing,
    decidedAt: record.decidedAt,
  };
  return encodeURIComponent(JSON.stringify(full));
}

/**
 * Accept-everything preset (the buyer clicked "Accept all"). Used by
 * the banner's primary CTA.
 */
export function acceptAll(): Omit<ConsentRecord, "version" | "necessary"> {
  return {
    decidedAt: new Date().toISOString(),
    analytics: true,
    marketing: true,
  };
}

/**
 * Reject-non-essential preset (the buyer clicked "Reject"). Only
 * necessary cookies; analytics + marketing off.
 */
export function rejectAll(): Omit<ConsentRecord, "version" | "necessary"> {
  return {
    decidedAt: new Date().toISOString(),
    analytics: false,
    marketing: false,
  };
}
