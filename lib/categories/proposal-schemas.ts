import { z } from "zod";

/**
 * Pure schemas + slug maths for seller taxonomy proposals.
 *
 * Kept off "use server" and off the DB so both the browser form and the
 * server action validate identically, and so slugify is unit-testable.
 */

/** Sentinel the shelf picker uses for "my shelf isn't listed". */
export const PROPOSE_SUBCATEGORY_SLUG = "__propose__";

/**
 * Label → URL slug. Lowercase, ASCII, hyphen-separated.
 *
 * Diacritics are folded (NFD + strip marks) rather than dropped, so
 * "Châle" becomes "chale", not "chle". Ampersands become "and" because
 * "&" is not URL-safe and "-" alone would lose the word.
 */
export function slugifyLabel(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
}

/**
 * Make a slug unique against slugs already in use, by suffixing -2, -3, …
 * Returns the base when it's free.
 */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
  // 999 collisions on one label is not a real scenario; fail loudly rather
  // than return a slug we know is taken.
  throw new Error(`uniqueSlug: exhausted suffixes for "${base}"`);
}

const label = z
  .string()
  .trim()
  .min(2, "Give the shelf a name — at least 2 characters.")
  .max(60, "Keep the name under 60 characters.")
  // A label that slugifies to nothing ("!!!", "———") would produce an
  // unroutable shelf, so reject it at the edge rather than at insert.
  .refine((v) => slugifyLabel(v).length >= 2, {
    message: "Use letters or numbers — e.g. Kurtas, Brass lamps.",
  });

export const proposeSubcategorySchema = z.object({
  productId: z.string().uuid(),
  /** The category the new shelf belongs under. */
  categorySlug: z.string().trim().min(2, "Pick the category it belongs under."),
  label,
  note: z
    .string()
    .trim()
    .max(300, "Keep the note under 300 characters.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});
export type ProposeSubcategoryInput = z.infer<typeof proposeSubcategorySchema>;

export const reviewProposalSchema = z
  .object({
    proposalId: z.string().uuid(),
    decision: z.enum(["approve", "reject"]),
    /** Admin may correct the seller's wording before it goes live. */
    label: z
      .string()
      .trim()
      .max(60, "Keep the name under 60 characters.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    reviewNote: z
      .string()
      .trim()
      .max(500, "Keep the note under 500 characters.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
  })
  .superRefine((data, ctx) => {
    // A rejection the seller can't learn anything from is worse than none.
    if (data.decision === "reject" && !data.reviewNote) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reviewNote"],
        message: "Say why — the seller sees this.",
      });
    }
    if (data.decision === "approve" && data.label && slugifyLabel(data.label).length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["label"],
        message: "Use letters or numbers.",
      });
    }
  });
export type ReviewProposalInput = z.infer<typeof reviewProposalSchema>;
