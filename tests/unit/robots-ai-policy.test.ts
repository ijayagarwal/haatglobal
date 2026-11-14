import { describe, expect, it } from "vitest";
import robots from "@/app/robots";

/**
 * The AI-crawler policy is a deliberate business decision (see app/robots.ts),
 * and it is the kind of thing a well-meaning "tighten security" edit silently
 * reverses. These lock the intent, not the implementation.
 */
describe("robots.txt AI crawler policy", () => {
  const result = robots();
  const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
  const agents = rules.flatMap((r) =>
    Array.isArray(r.userAgent) ? r.userAgent : r.userAgent ? [r.userAgent] : [],
  );

  it("still serves the wildcard rule search engines rely on", () => {
    expect(agents).toContain("*");
  });

  it("names the retrieval bots that produce citations", () => {
    for (const bot of ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot", "ChatGPT-User"]) {
      expect(agents, `${bot} must be addressed`).toContain(bot);
    }
  });

  it("allows every AI agent it names — being cited is the point", () => {
    for (const rule of rules) {
      expect(rule.allow).toBe("/");
    }
  });

  it("keeps internal surfaces closed to every agent, AI included", () => {
    // Cloaking risk runs the other way too: an AI bot must not be granted
    // something a browser can't reach.
    for (const rule of rules) {
      const disallow = Array.isArray(rule.disallow)
        ? rule.disallow
        : rule.disallow
          ? [rule.disallow]
          : [];
      for (const path of ["/admin", "/field-rep", "/api"]) {
        expect(disallow, `${String(rule.userAgent)} must not expose ${path}`).toContain(path);
      }
    }
  });

  it("keeps every agent out of the crawl traps but on the canonical pages", () => {
    for (const rule of rules) {
      const disallow = Array.isArray(rule.disallow)
        ? rule.disallow
        : rule.disallow
          ? [rule.disallow]
          : [];
      for (const trap of ["/search", "/*?"]) {
        expect(disallow, `${String(rule.userAgent)} must skip ${trap}`).toContain(trap);
      }
      expect(rule.allow).toBe("/");
    }
  });

  it("advertises the sitemap", () => {
    expect(result.sitemap).toMatch(/\/sitemap\.xml$/);
  });
});
