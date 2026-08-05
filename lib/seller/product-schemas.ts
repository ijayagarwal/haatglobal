import { z } from "zod";

/**
 * Schemas for product Server Actions. The photo-upload pipeline needs three:
 *   • request    — what the client asks for before uploading
 *   • record     — what the client tells us once the upload finished
 *   • reorder    — array of canonical paths in their new order
 */

/** Cap across both paths — uploaded files and pasted links (Spec §15.2). */
export const MAX_PRODUCT_PHOTOS = 10;

export const productPhotoMediaTypeSchema = z.enum(["image/jpeg", "image/png", "image/webp"]);

export const requestProductPhotoUploadSchema = z.object({
  productId: z.string().uuid(),
  fileName: z.string().min(1).max(200),
  mediaType: productPhotoMediaTypeSchema,
  fileSizeBytes: z
    .number()
    .int()
    .positive()
    .max(8 * 1024 * 1024, "Photo must be 8 MB or smaller"),
});
export type RequestProductPhotoUploadInput = z.infer<typeof requestProductPhotoUploadSchema>;

export const recordProductPhotoSchema = z.object({
  productId: z.string().uuid(),
  path: z.string().min(1),
  mediaType: productPhotoMediaTypeSchema,
  bytes: z.number().int().positive(),
  alt: z.string().trim().max(200).optional().default(""),
});
export type RecordProductPhotoInput = z.infer<typeof recordProductPhotoSchema>;

export const removeProductPhotoSchema = z.object({
  productId: z.string().uuid(),
  path: z.string().min(1),
});
export type RemoveProductPhotoInput = z.infer<typeof removeProductPhotoSchema>;

export const reorderProductPhotosSchema = z.object({
  productId: z.string().uuid(),
  paths: z.array(z.string().min(1)).min(1).max(10),
});
export type ReorderProductPhotosInput = z.infer<typeof reorderProductPhotosSchema>;
