/**
 * Help-corpus helpers — Plan P5.C085.
 *
 * Pins the search ranking + the basic shape of the seeded
 * corpus. The AI deflection helper feeds the corpus to Claude
 * one-shot, so a malformed entry would surface as garbage
 * suggestions; the schema-shape tests guard against drift.
 */

import { describe, expect, it } from "vitest";
import {
  articlesInCategory,
  findArticleBySlug,
  HELP_ARTICLES,
  HELP_CATEGORIES,
  searchArticles,
} from "@/lib/help/articles";
import { nextStatusAfterAdminReply, nextStatusAfterUserReply } from "@/lib/help/ticket-lifecycle";

describe("HELP_ARTICLES corpus shape", () => {
  it("ships 20 seed articles per Build Spec §13.3", () => {
    expect(HELP_ARTICLES.length).toBe(20);
  });

  it("every article has a unique slug", () => {
    const slugs = HELP_ARTICLES.map((a) => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("every article has a non-empty title + summary + body", () => {
    for (const article of HELP_ARTICLES) {
      expect(article.title.trim().length).toBeGreaterThan(0);
      expect(article.summary.trim().length).toBeGreaterThan(0);
      expect(article.body.trim().length).toBeGreaterThan(0);
    }
  });

  it("every article's category is declared in HELP_CATEGORIES", () => {
    const validKeys = new Set(HELP_CATEGORIES.map((c) => c.key));
    for (const a of HELP_ARTICLES) {
      expect(validKeys.has(a.category)).toBe(true);
    }
  });

  it("covers every category with at least one article", () => {
    for (const cat of HELP_CATEGORIES) {
      expect(articlesInCategory(cat.key).length).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("findArticleBySlug", () => {
  it("returns the matching article when the slug is known", () => {
    const a = findArticleBySlug("how-do-i-track-my-order");
    expect(a).not.toBeNull();
    expect(a?.title).toMatch(/track/i);
  });

  it("returns null for an unknown slug", () => {
    expect(findArticleBySlug("never-was")).toBeNull();
  });
});

describe("searchArticles", () => {
  it("returns nothing for an empty query", () => {
    expect(searchArticles("")).toEqual([]);
    expect(searchArticles("   ")).toEqual([]);
  });

  it("returns nothing when no tokens are ≥2 chars", () => {
    expect(searchArticles("a b")).toEqual([]);
  });

  it("weights title hits higher than summary or tag hits", () => {
    // 'rfq' is in the title of "How do I submit an RFQ?" and a tag
    // elsewhere — the titled article should rank first.
    const results = searchArticles("rfq");
    expect(results[0]?.slug).toBe("how-do-i-submit-an-rfq");
  });

  it("matches on tags (case-insensitive)", () => {
    const results = searchArticles("escrow");
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]?.slug).toMatch(/payment|secure/);
  });

  it("matches on multi-word queries (intersection of tokens)", () => {
    const results = searchArticles("seller tier");
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]?.title.toLowerCase()).toMatch(/tier/);
  });

  it("returns empty for a query with no matches", () => {
    expect(searchArticles("zzzzzzzz")).toEqual([]);
  });
});

describe("nextStatusAfterAdminReply", () => {
  it("flips an open ticket to in_progress on first admin reply", () => {
    expect(nextStatusAfterAdminReply({ status: "open" })).toBe("in_progress");
  });

  it("keeps in_progress unchanged when admin replies again", () => {
    expect(nextStatusAfterAdminReply({ status: "in_progress" })).toBe("in_progress");
  });

  it("preserves a resolved status (admin replying doesn't reopen)", () => {
    expect(nextStatusAfterAdminReply({ status: "resolved" })).toBe("resolved");
  });

  it("preserves a closed status", () => {
    expect(nextStatusAfterAdminReply({ status: "closed" })).toBe("closed");
  });
});

describe("nextStatusAfterUserReply", () => {
  it("reopens a resolved ticket — the answer evidently didn't land", () => {
    expect(nextStatusAfterUserReply({ status: "resolved" })).toBe("open");
  });

  it("reopens a closed ticket", () => {
    expect(nextStatusAfterUserReply({ status: "closed" })).toBe("open");
  });

  it("puts an in_progress ticket back in the queue as open", () => {
    expect(nextStatusAfterUserReply({ status: "in_progress" })).toBe("open");
  });

  it("leaves an already-open ticket open", () => {
    expect(nextStatusAfterUserReply({ status: "open" })).toBe("open");
  });
});
