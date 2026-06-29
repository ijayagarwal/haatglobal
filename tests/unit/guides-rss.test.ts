import { describe, expect, it } from "vitest";
import { GUIDES } from "@/lib/guides/registry";
import { buildGuidesRssXml } from "@/lib/guides/rss";
import type { Guide } from "@/lib/guides/types";

describe("buildGuidesRssXml", () => {
  const xml = buildGuidesRssXml(GUIDES);

  it("is well-formed RSS with a channel header", () => {
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain("<channel>");
    expect(xml).toContain("<title>haat guides</title>");
    expect(xml).toContain("<link>https://haatglobal.com/guides</link>");
  });

  it("emits one item per guide with an absolute permalink", () => {
    const items = xml.match(/<item>/g) ?? [];
    expect(items.length).toBe(GUIDES.length);
    for (const g of GUIDES) {
      expect(xml).toContain(`https://haatglobal.com/guides/${g.slug}`);
    }
  });

  it("escapes XML special characters in titles", () => {
    const g: Guide = {
      slug: "x",
      title: "A & B < C > D",
      description: "d",
      audience: "buyers",
      category: "Buying",
      updatedAt: "2026-06-20",
      readMinutes: 1,
      intro: "i",
      body: [],
    };
    const out = buildGuidesRssXml([g]);
    expect(out).toContain("A &amp; B &lt; C &gt; D");
    expect(out).not.toContain("A & B < C > D");
  });

  it("uses an RFC-822 pubDate", () => {
    expect(xml).toMatch(/<pubDate>[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2}/);
  });
});
