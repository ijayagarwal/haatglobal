import { describe, expect, it } from "vitest";
import { isInternalHref, parseInline, stripInline } from "@/lib/guides/inline";
import { GUIDES, getGuide, getRelatedGuides } from "@/lib/guides/registry";
import type { Guide } from "@/lib/guides/types";

/** Every author-written string in a guide that may contain inline links. */
function textFields(g: Guide): string[] {
  const out: string[] = [g.intro];
  for (const b of g.body) {
    if (b.kind === "p" || b.kind === "h2" || b.kind === "note") out.push(b.text);
    if (b.kind === "list") out.push(...b.items);
  }
  for (const f of g.faqs ?? []) out.push(f.q, f.a);
  if (g.cta) out.push(g.cta.heading, g.cta.body);
  return out;
}

function linkHrefs(text: string): string[] {
  return parseInline(text).flatMap((t) => (t.t === "link" ? [t.href] : []));
}

describe("guides registry", () => {
  it("ships at least 20 guides", () => {
    expect(GUIDES.length).toBeGreaterThanOrEqual(20);
  });

  it("has unique slugs", () => {
    const slugs = GUIDES.map((g) => g.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("every guide has the required, non-empty fields", () => {
    for (const g of GUIDES) {
      expect(g.title.length, g.slug).toBeGreaterThan(0);
      expect(g.intro.length, g.slug).toBeGreaterThan(0);
      expect(g.body.length, g.slug).toBeGreaterThan(0);
      expect(g.category.length, g.slug).toBeGreaterThan(0);
      expect(g.readMinutes, g.slug).toBeGreaterThan(0);
      expect(["sellers", "buyers"], g.slug).toContain(g.audience);
      expect(g.updatedAt, g.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(g.slug, g.slug).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it("descriptions sit in a sensible meta-description range", () => {
    for (const g of GUIDES) {
      expect(g.description.length, `${g.slug} too short`).toBeGreaterThan(50);
      expect(g.description.length, `${g.slug} too long`).toBeLessThanOrEqual(200);
    }
  });

  it("CTA links are internal paths", () => {
    for (const g of GUIDES) {
      if (g.cta) expect(g.cta.href.startsWith("/"), g.slug).toBe(true);
    }
  });

  it("related slugs resolve to real guides and aren't self-references", () => {
    for (const g of GUIDES) {
      for (const slug of g.related ?? []) {
        expect(getGuide(slug), `${g.slug} → ${slug}`).toBeDefined();
        expect(slug).not.toBe(g.slug);
      }
    }
  });

  it("has no broken internal /guides/ links in its copy", () => {
    for (const g of GUIDES) {
      for (const text of textFields(g)) {
        for (const href of linkHrefs(text)) {
          expect(href.length, g.slug).toBeGreaterThan(0);
          if (href.startsWith("/guides/")) {
            const slug = href.slice("/guides/".length);
            expect(getGuide(slug), `${g.slug} links to missing ${href}`).toBeDefined();
          } else {
            // Every other link must be an in-app path or an absolute URL.
            expect(href.startsWith("/") || /^https?:\/\//.test(href), `${g.slug}: ${href}`).toBe(
              true,
            );
          }
        }
      }
    }
  });

  it("getRelatedGuides returns resolved Guide objects", () => {
    const withRelated = GUIDES.find((g) => (g.related?.length ?? 0) > 0);
    expect(withRelated).toBeDefined();
    if (withRelated) {
      const related = getRelatedGuides(withRelated);
      expect(related.length).toBe(withRelated.related?.length);
      expect(related.every((r) => typeof r.title === "string")).toBe(true);
    }
  });
});

describe("inline link parser", () => {
  it("returns a single text token when there are no links", () => {
    expect(parseInline("plain text")).toEqual([{ t: "text", value: "plain text" }]);
  });

  it("splits text around a link", () => {
    expect(parseInline("see [the guide](/guides/x) now")).toEqual([
      { t: "text", value: "see " },
      { t: "link", label: "the guide", href: "/guides/x" },
      { t: "text", value: " now" },
    ]);
  });

  it("handles a link at the very start and end", () => {
    expect(parseInline("[a](/a) and [b](https://x.test)")).toEqual([
      { t: "link", label: "a", href: "/a" },
      { t: "text", value: " and " },
      { t: "link", label: "b", href: "https://x.test" },
    ]);
  });

  it("stripInline flattens links to their label", () => {
    expect(stripInline("see [the guide](/guides/x) now")).toBe("see the guide now");
  });

  it("isInternalHref distinguishes app paths from external URLs", () => {
    expect(isInternalHref("/sell")).toBe(true);
    expect(isInternalHref("https://example.com")).toBe(false);
  });
});
