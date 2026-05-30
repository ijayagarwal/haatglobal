/**
 * Pure helpers for composing the "indexable text" we hand to the
 * embedding provider. Split from lib/ai/embeddings.ts so unit tests
 * don't transitively import the DB client + env validator.
 */

export function buildIndexableText(input: {
  titleEn: string | null;
  descriptionEn: string | null;
  searchTags: string[] | undefined;
  categoryName: string | null;
}): string {
  return [input.titleEn, input.descriptionEn, ...(input.searchTags ?? []), input.categoryName]
    .filter((s): s is string => Boolean(s) && (s as string).trim().length > 0)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
