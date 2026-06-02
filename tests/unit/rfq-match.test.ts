/**
 * Pure RFQ matcher helpers — Plan P5.C030.
 *
 * Pins the deterministic parts of the matcher so the orchestrator
 * (lib/rfq/match.ts) can stay thin + swappable. These helpers are
 * what the AI rerank layers on top of; if the AI hiccupps, the
 * fallback uses these directly so the cohort is never empty.
 */

import { describe, expect, it } from "vitest";
import {
  filterRuleBased,
  INVITE_COUNT,
  pickInvitees,
  preAiRank,
  type SellerCandidate,
  SHORTLIST_SIZE,
  shortlistForAi,
} from "@/lib/rfq/match-types";

function candidate(overrides: Partial<SellerCandidate> = {}): SellerCandidate {
  return {
    sellerId: overrides.sellerId ?? "s-1",
    matchingProductCount: 4,
    shipsToDestination: true,
    isTradeTier: true,
    totalOrders: 10,
    avgRating: 4.5,
    daysSinceLastListing: 7,
    ...overrides,
  };
}

describe("filterRuleBased", () => {
  it("drops non-trade-tier sellers", () => {
    const survivors = filterRuleBased([
      candidate({ sellerId: "verified-tier", isTradeTier: false }),
      candidate({ sellerId: "trade-tier", isTradeTier: true }),
    ]);
    expect(survivors.map((s) => s.sellerId)).toEqual(["trade-tier"]);
  });

  it("drops sellers that don't ship to the destination", () => {
    const survivors = filterRuleBased([
      candidate({ sellerId: "no-ship", shipsToDestination: false }),
      candidate({ sellerId: "ships", shipsToDestination: true }),
    ]);
    expect(survivors.map((s) => s.sellerId)).toEqual(["ships"]);
  });

  it("drops sellers with zero matching products", () => {
    const survivors = filterRuleBased([
      candidate({ sellerId: "empty", matchingProductCount: 0 }),
      candidate({ sellerId: "has-one", matchingProductCount: 1 }),
    ]);
    expect(survivors.map((s) => s.sellerId)).toEqual(["has-one"]);
  });

  it("returns empty when no one qualifies", () => {
    expect(
      filterRuleBased([
        candidate({ isTradeTier: false }),
        candidate({ shipsToDestination: false }),
        candidate({ matchingProductCount: 0 }),
      ]),
    ).toEqual([]);
  });
});

describe("preAiRank", () => {
  it("orders by matching product depth first (capped at 10)", () => {
    const ranked = preAiRank([
      candidate({ sellerId: "shallow", matchingProductCount: 1 }),
      candidate({ sellerId: "deep", matchingProductCount: 8 }),
      candidate({ sellerId: "medium", matchingProductCount: 3 }),
    ]);
    expect(ranked.map((c) => c.sellerId)).toEqual(["deep", "medium", "shallow"]);
  });

  it("treats depth above 10 as equivalent — falls through to rating tiebreaker", () => {
    const ranked = preAiRank([
      candidate({ sellerId: "many-low", matchingProductCount: 50, avgRating: 3.5 }),
      candidate({ sellerId: "many-high", matchingProductCount: 25, avgRating: 4.9 }),
    ]);
    expect(ranked[0]?.sellerId).toBe("many-high");
  });

  it("uses orders as second tiebreaker when depth + rating are equal", () => {
    const ranked = preAiRank([
      candidate({ sellerId: "few-orders", totalOrders: 5 }),
      candidate({ sellerId: "many-orders", totalOrders: 200 }),
    ]);
    expect(ranked[0]?.sellerId).toBe("many-orders");
  });

  it("treats null rating as zero (worst)", () => {
    const ranked = preAiRank([
      candidate({ sellerId: "rated", avgRating: 4.0 }),
      candidate({ sellerId: "unrated", avgRating: null }),
    ]);
    expect(ranked[0]?.sellerId).toBe("rated");
  });

  it("does not mutate input array", () => {
    const input = [
      candidate({ sellerId: "a", matchingProductCount: 1 }),
      candidate({ sellerId: "b", matchingProductCount: 9 }),
    ];
    const original = input.map((c) => c.sellerId);
    preAiRank(input);
    expect(input.map((c) => c.sellerId)).toEqual(original);
  });
});

describe("shortlistForAi", () => {
  it("caps the shortlist at SHORTLIST_SIZE", () => {
    const many = Array.from({ length: SHORTLIST_SIZE + 20 }, (_, i) =>
      candidate({ sellerId: `s-${i}` }),
    );
    expect(shortlistForAi(many).length).toBe(SHORTLIST_SIZE);
  });

  it("returns everyone when count is below SHORTLIST_SIZE", () => {
    const few = [candidate({ sellerId: "a" }), candidate({ sellerId: "b" })];
    expect(shortlistForAi(few).length).toBe(2);
  });
});

describe("pickInvitees", () => {
  const shortlist = [
    candidate({ sellerId: "a" }),
    candidate({ sellerId: "b" }),
    candidate({ sellerId: "c" }),
    candidate({ sellerId: "d" }),
  ];

  it("applies AI scores from the ranking result", () => {
    const picked = pickInvitees(shortlist, {
      rankings: [
        { sellerId: "a", score: 0.4 },
        { sellerId: "b", score: 0.9 },
        { sellerId: "c", score: 0.6 },
        { sellerId: "d", score: 0.2 },
      ],
    });
    expect(picked.map((p) => p.seller.sellerId)).toEqual(["b", "c", "a", "d"]);
    expect(picked[0]?.score).toBe(0.9);
  });

  it("drops sellers with zero score (Claude said 'no signal')", () => {
    const picked = pickInvitees(shortlist, {
      rankings: [
        { sellerId: "a", score: 0.8 },
        { sellerId: "b", score: 0 },
        { sellerId: "c", score: 0.5 },
      ],
    });
    expect(picked.map((p) => p.seller.sellerId)).toEqual(["a", "c"]);
  });

  it("drops sellers Claude omitted from the rankings entirely", () => {
    const picked = pickInvitees(shortlist, {
      rankings: [
        { sellerId: "a", score: 0.8 },
        { sellerId: "c", score: 0.5 },
      ],
    });
    expect(picked.map((p) => p.seller.sellerId)).toEqual(["a", "c"]);
  });

  it("caps at INVITE_COUNT even when many sellers score positive", () => {
    const big = Array.from({ length: INVITE_COUNT + 5 }, (_, i) =>
      candidate({ sellerId: `s-${i}` }),
    );
    const picked = pickInvitees(big, {
      rankings: big.map((c, i) => ({ sellerId: c.sellerId, score: 0.5 + i * 0.01 })),
    });
    expect(picked.length).toBe(INVITE_COUNT);
  });

  it("returns empty when no rankings have positive scores", () => {
    const picked = pickInvitees(shortlist, {
      rankings: shortlist.map((c) => ({ sellerId: c.sellerId, score: 0 })),
    });
    expect(picked).toEqual([]);
  });

  it("preserves reasoning when present", () => {
    const picked = pickInvitees(shortlist, {
      rankings: [{ sellerId: "a", score: 0.9, reasoning: "Direct fit on materials + cert match" }],
    });
    expect(picked[0]?.reasoning).toBe("Direct fit on materials + cert match");
  });
});
