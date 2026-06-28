/**
 * Guides — haat's SEO content hub (/guides).
 *
 * Long-form articles that answer the questions our two audiences actually
 * search for ("best platforms to sell globally from India", "how do import
 * duties work when buying from India"), each ending in an honest nudge
 * toward the relevant haat surface. Content is plain typed data (no MDX
 * dependency) so it's type-checked, testable, and trivially indexable by
 * the sitemap.
 *
 * Inline links inside body/intro/FAQ text use a tiny markdown-style
 * `[label](/path)` syntax, parsed + rendered safely (no dangerouslySet
 * HTML) by lib/guides/inline.ts.
 */

export type GuideAudience = "sellers" | "buyers";

export type GuideBlock =
  | { kind: "h2"; text: string }
  | { kind: "p"; text: string }
  | { kind: "list"; ordered?: boolean; items: string[] }
  | { kind: "note"; text: string };

export type GuideFaq = { q: string; a: string };

export type GuideCta = {
  heading: string;
  body: string;
  href: string;
  label: string;
};

export type Guide = {
  /** URL slug — /guides/[slug]. Unique, kebab-case. */
  slug: string;
  /** H1 + the base of the <title>. */
  title: string;
  /** Meta description (~150–160 chars) + the index card blurb. */
  description: string;
  audience: GuideAudience;
  /** Short grouping label, e.g. "Exporting", "Buying", "Craft guides". */
  category: string;
  /** ISO yyyy-mm-dd — drives Article dateModified + sitemap lastModified. */
  updatedAt: string;
  /** Estimated reading time, shown in the byline. */
  readMinutes: number;
  /** Lead paragraph under the H1. */
  intro: string;
  body: GuideBlock[];
  /** Optional Q&A → rendered visibly AND as FAQPage JSON-LD. */
  faqs?: GuideFaq[];
  /** Closing call-to-action card. */
  cta?: GuideCta;
  /** Slugs of related guides (rendered as a "Keep reading" list). */
  related?: string[];
};
