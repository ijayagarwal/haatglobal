/**
 * Pure quote-lifecycle helpers — Plan P5.C045.
 *
 * canAcceptQuote / canCounterQuote / deriveContractTerms — the
 * three pure pre-conditions/derivations the buyer actions wrap.
 * Every wrong-state edge case here directly corresponds to a
 * "couldn't accept" or "couldn't counter" error the buyer sees, so
 * the boundary tests matter.
 */

import { describe, expect, it } from "vitest";
import {
  canAcceptQuote,
  canCounterQuote,
  deriveContractTerms,
  LOSING_QUOTE_STATUSES_TO_DECLINE,
} from "@/lib/rfq/quote-lifecycle";

const FUTURE = new Date("2026-07-01T00:00:00Z");
const PAST = new Date("2026-05-01T00:00:00Z");
const NOW = new Date("2026-06-02T00:00:00Z");

describe("canAcceptQuote", () => {
  const base = {
    rfqStatus: "open" as const,
    rfqClosesAt: FUTURE,
    quoteStatus: "submitted" as const,
    signatureName: "David Whitaker",
    now: NOW,
  };

  it("approves a submitted quote on an open RFQ with a signed name", () => {
    expect(canAcceptQuote(base)).toEqual({ ok: true });
  });

  it("approves a countered quote (buyer accepts their own counter terms)", () => {
    expect(canAcceptQuote({ ...base, quoteStatus: "countered" })).toEqual({ ok: true });
  });

  it("rejects if RFQ is awarded already", () => {
    const out = canAcceptQuote({ ...base, rfqStatus: "awarded" });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toMatch(/no longer open/);
  });

  it("rejects if window has elapsed", () => {
    const out = canAcceptQuote({ ...base, rfqClosesAt: PAST });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toMatch(/closed/);
  });

  it("rejects when the quote status is invited (no quote to accept)", () => {
    const out = canAcceptQuote({ ...base, quoteStatus: "invited" });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toMatch(/submitted or countered/);
  });

  it("rejects already-decided quotes", () => {
    for (const status of ["accepted", "declined", "withdrawn", "expired"] as const) {
      const out = canAcceptQuote({ ...base, quoteStatus: status });
      expect(out.ok).toBe(false);
    }
  });

  it("rejects an empty / single-char signature", () => {
    for (const sig of ["", "  ", "a", "  a  "]) {
      const out = canAcceptQuote({ ...base, signatureName: sig });
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.reason).toMatch(/Type your full name/);
    }
  });

  it("rejects an absurdly long signature", () => {
    const out = canAcceptQuote({ ...base, signatureName: "x".repeat(121) });
    expect(out.ok).toBe(false);
  });
});

describe("canCounterQuote", () => {
  const base = {
    rfqStatus: "open" as const,
    rfqClosesAt: FUTURE,
    quoteStatus: "submitted" as const,
    hasExistingCounter: false,
    counterOffer: { unitPriceUsdMinor: 180 },
    now: NOW,
  };

  it("approves a fresh counter on a submitted quote", () => {
    expect(canCounterQuote(base)).toEqual({ ok: true });
  });

  it("approves a counter that changes only lead time", () => {
    expect(
      canCounterQuote({
        ...base,
        counterOffer: { leadTimeDays: 14 },
      }),
    ).toEqual({ ok: true });
  });

  it("approves a counter that changes only payment terms", () => {
    expect(
      canCounterQuote({
        ...base,
        counterOffer: { paymentTerms: ["NET60"] },
      }),
    ).toEqual({ ok: true });
  });

  it("rejects when the cohort window has closed", () => {
    const out = canCounterQuote({ ...base, rfqClosesAt: PAST });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toMatch(/closed/);
  });

  it("rejects when quote is already countered (one round)", () => {
    const out = canCounterQuote({ ...base, hasExistingCounter: true });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toMatch(/one round/);
  });

  it("rejects when the quote isn't in submitted state", () => {
    for (const status of ["invited", "countered", "accepted", "declined", "withdrawn"] as const) {
      const out = canCounterQuote({ ...base, quoteStatus: status });
      expect(out.ok).toBe(false);
    }
  });

  it("rejects empty / no-change counter-offers", () => {
    const out = canCounterQuote({
      ...base,
      counterOffer: {},
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toMatch(/change at least one term/);
  });

  it("treats zero or negative numbers as no-change", () => {
    const zeroPrice = canCounterQuote({
      ...base,
      counterOffer: { unitPriceUsdMinor: 0 },
    });
    expect(zeroPrice.ok).toBe(false);

    const negativeLead = canCounterQuote({
      ...base,
      counterOffer: { leadTimeDays: -1 },
    });
    expect(negativeLead.ok).toBe(false);
  });
});

describe("deriveContractTerms", () => {
  it("uses the quote's terms when no counter exists", () => {
    const terms = deriveContractTerms({
      quote: { unitPriceUsdMinor: 200, leadTimeDays: 21, paymentTerms: ["NET30"] },
      counterOffer: null,
      rfqQuantity: 1_000,
    });
    expect(terms).toEqual({
      unitPriceUsdMinor: 200,
      leadTimeDays: 21,
      paymentTerms: ["NET30"],
      quantity: 1_000,
      totalUsdMinor: 200_000,
    });
  });

  it("layers buyer's counter on top — counter wins where defined", () => {
    const terms = deriveContractTerms({
      quote: { unitPriceUsdMinor: 200, leadTimeDays: 21, paymentTerms: ["NET30"] },
      counterOffer: { unitPriceUsdMinor: 175, paymentTerms: ["NET60"] },
      rfqQuantity: 500,
    });
    expect(terms).toEqual({
      unitPriceUsdMinor: 175,
      leadTimeDays: 21,
      paymentTerms: ["NET60"],
      quantity: 500,
      totalUsdMinor: 87_500,
    });
  });

  it("inherits original payment terms when counter has empty paymentTerms array", () => {
    const terms = deriveContractTerms({
      quote: { unitPriceUsdMinor: 200, leadTimeDays: 21, paymentTerms: ["NET30"] },
      counterOffer: { unitPriceUsdMinor: 175, paymentTerms: [] },
      rfqQuantity: 100,
    });
    expect(terms?.paymentTerms).toEqual(["NET30"]);
  });

  it("returns null when neither the quote nor counter has price + lead time", () => {
    expect(
      deriveContractTerms({
        quote: { unitPriceUsdMinor: null, leadTimeDays: 21, paymentTerms: [] },
        counterOffer: null,
        rfqQuantity: 100,
      }),
    ).toBeNull();

    expect(
      deriveContractTerms({
        quote: { unitPriceUsdMinor: 200, leadTimeDays: null, paymentTerms: [] },
        counterOffer: null,
        rfqQuantity: 100,
      }),
    ).toBeNull();
  });

  it("computes totalUsdMinor as unitPrice × quantity (minor units in, minor units out)", () => {
    const terms = deriveContractTerms({
      quote: { unitPriceUsdMinor: 185, leadTimeDays: 14, paymentTerms: ["LC"] },
      counterOffer: null,
      rfqQuantity: 5_000,
    });
    // $1.85 × 5000 = $9,250 → 925_000 minor units
    expect(terms?.totalUsdMinor).toBe(925_000);
  });
});

describe("LOSING_QUOTE_STATUSES_TO_DECLINE", () => {
  it("covers every still-active quote state that gets auto-declined on accept", () => {
    expect(LOSING_QUOTE_STATUSES_TO_DECLINE).toEqual(
      expect.arrayContaining(["invited", "submitted", "countered"]),
    );
  });

  it("does not touch already-terminal states", () => {
    for (const terminal of ["accepted", "declined", "withdrawn", "expired"]) {
      expect(LOSING_QUOTE_STATUSES_TO_DECLINE).not.toContain(terminal);
    }
  });
});
