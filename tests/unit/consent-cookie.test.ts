/**
 * Cookie consent parsing — Plan P4.C080.
 *
 * The banner suppression depends on `parseConsentCookie` rejecting
 * malformed or stale-versioned cookies (so a buyer who saw a v1
 * banner gets re-prompted when v2 ships). Tests pin both the happy
 * path + every malformed shape we've seen in the wild.
 */

import { describe, expect, it } from "vitest";
import {
  acceptAll,
  CONSENT_COOKIE_VERSION,
  parseConsentCookie,
  rejectAll,
  serialiseConsent,
} from "@/lib/consent/cookie";

describe("parseConsentCookie", () => {
  it("returns null on missing input", () => {
    expect(parseConsentCookie(null)).toBeNull();
    expect(parseConsentCookie(undefined)).toBeNull();
    expect(parseConsentCookie("")).toBeNull();
  });

  it("returns null on malformed JSON", () => {
    expect(parseConsentCookie("{not json}")).toBeNull();
  });

  it("returns null on missing version", () => {
    expect(parseConsentCookie(encodeURIComponent(JSON.stringify({ analytics: true })))).toBeNull();
  });

  it("returns null on stale version", () => {
    expect(
      parseConsentCookie(
        encodeURIComponent(JSON.stringify({ version: 0, analytics: true, marketing: true })),
      ),
    ).toBeNull();
  });

  it("round-trips a valid record", () => {
    const choice = acceptAll();
    const cookie = serialiseConsent(choice);
    const parsed = parseConsentCookie(cookie);
    expect(parsed?.analytics).toBe(true);
    expect(parsed?.marketing).toBe(true);
    expect(parsed?.necessary).toBe(true);
    expect(parsed?.version).toBe(CONSENT_COOKIE_VERSION);
  });

  it("respects reject-all preset", () => {
    const choice = rejectAll();
    const parsed = parseConsentCookie(serialiseConsent(choice));
    expect(parsed?.analytics).toBe(false);
    expect(parsed?.marketing).toBe(false);
  });

  it("coerces truthy non-boolean to false on consent flags", () => {
    const cookie = encodeURIComponent(
      JSON.stringify({
        version: CONSENT_COOKIE_VERSION,
        decidedAt: "2026-06-01T00:00:00Z",
        analytics: "yes",
        marketing: 1,
      }),
    );
    const parsed = parseConsentCookie(cookie);
    expect(parsed?.analytics).toBe(false);
    expect(parsed?.marketing).toBe(false);
  });
});
