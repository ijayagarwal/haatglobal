/**
 * Zod schema for the AI Listing Creator output (Spec §7.3 / §10 S-03).
 *
 * Drives messages.parse() — Anthropic returns JSON that is validated against
 * this schema at the SDK layer. If validation fails the caller throws; we
 * never silently coerce. The shape is the contract between the LLM and the
 * publish action (P2.C071), which writes these fields straight onto a draft
 * products row.
 */

import { z } from "zod";

export const listingDimensionsSchema = z.object({
  lengthCm: z.number().positive(),
  widthCm: z.number().positive(),
  heightCm: z.number().positive(),
});

export const listingPriceBandSchema = z.object({
  minUsd: z.number().positive(),
  maxUsd: z.number().positive(),
});

export const listingOutputSchema = z.object({
  titleEn: z
    .string()
    .min(20, "Title is too short — describe the craft + region.")
    .max(120, "Title is too long — keep it under 120 characters."),
  descriptionEn: z
    .string()
    .min(120, "Description is too short — at least 3 sentences.")
    .max(1200, "Description is too long — keep it under 1200 characters."),
  searchTags: z.array(z.string().trim().min(2).max(40)).min(3).max(10),
  suggestedHsCode: z.string().regex(/^[0-9]{4,8}$/, "HS code must be 4-8 digits."),
  suggestedWeightG: z.number().int().positive().max(100_000),
  suggestedDimsCm: listingDimensionsSchema,
  suggestedPriceBandUsd: listingPriceBandSchema,
  categoryConfidence: z.number().min(0).max(1),
  restrictedGoodsFlag: z.boolean(),
  restrictedGoodsReason: z.string().nullable(),
});

export type ListingOutput = z.infer<typeof listingOutputSchema>;
