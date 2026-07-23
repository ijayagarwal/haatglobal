"use client";

/**
 * Client-side image downscale + re-compress, run before every product-photo
 * upload.
 *
 * Why: sellers upload straight from their phones — 3–8 MB, 4000px JPEGs.
 * Stored raw, they blew through the Supabase storage + image-transformation
 * account limits (uploads started failing), and forced a runtime resize on
 * every view. Shrinking each photo to a web size ONCE, here in the browser,
 * fixes all three: ~5× less stored, no runtime transform needed (we serve
 * the original object), and faster uploads.
 *
 * Product photos are opaque, so we flatten onto white and emit JPEG — the
 * right format for photographs. If anything is unsupported or the result
 * wouldn't be smaller, we return the original file untouched (never block an
 * upload on compression).
 */

const MAX_EDGE = 1600; // longest side, px — plenty for a 4:5 detail view
const QUALITY = 0.82;
// Below this, a photo is already web-sized; don't re-encode (avoids
// generation loss on files that don't need it).
const SKIP_UNDER_BYTES = 400_000;

export async function compressImage(file: File): Promise<File> {
  if (!/^image\/(jpe?g|png|webp)$/i.test(file.type)) return file;
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }

  const { width, height } = bitmap;
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  // Already small enough and light enough → leave it alone.
  if (scale === 1 && file.size < SKIP_UNDER_BYTES) {
    bitmap.close?.();
    return file;
  }

  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close?.();
    return file;
  }
  // Flatten transparency to white so a PNG cut-out becomes a normal product
  // photo rather than a black background under JPEG.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", QUALITY),
  );
  if (!blob || blob.size >= file.size) return file; // no win → keep original

  const base = file.name.replace(/\.[^.]+$/, "");
  return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}
