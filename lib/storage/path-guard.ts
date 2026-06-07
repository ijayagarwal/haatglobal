/**
 * Pure storage-path guards — Plan P6.C059.
 *
 * The upload tickets mint paths shaped
 * `{sellerId}/{productId}/...`. When the client hands a path
 * back to us via recordProductPhoto, the trust boundary is the
 * Server Action. These pure helpers pin the validation logic so
 * the boundary tests can exhaustively cover traversal /
 * cross-product attempts without dragging in the action's DB
 * dependencies.
 */

/**
 * True iff the path is anchored to the owned (seller, product)
 * pair AND contains no `..` segment AND no whitespace or
 * control characters. Reject everything else.
 */
export function isOwnedProductPhotoPath(
  path: string,
  sellerId: string,
  productId: string,
): boolean {
  if (!path || !sellerId || !productId) return false;
  const expectedPrefix = `${sellerId}/${productId}/`;
  if (!path.startsWith(expectedPrefix)) return false;
  if (path.includes("..")) return false;
  // Backslashes / spaces / tabs / newlines are not produced by
  // our ticket mint but can break downstream code paths.
  if (/[\s\\]/.test(path)) return false;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: explicit NUL/control-char guard
  if (/[\x00-\x1f]/.test(path)) return false;
  return true;
}
