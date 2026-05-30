import { z } from "zod";
import { emailSchema } from "@/lib/auth/schemas";
import { indianPhoneSchema } from "@/lib/seller/schemas";

/**
 * Shape rep-supplied seed data for a new onboarding.
 *
 * Phone is required at start because Aadhaar OTP (step 3) is locked to it
 * server-side and the rep can't change it later — this is what makes the
 * "OTP goes to the seller, never the rep" guarantee enforceable.
 */
export const repStartOnboardingSchema = z.object({
  sellerEmail: emailSchema,
  sellerName: z.string().trim().min(2, "Seller's name is required").max(120),
  sellerPhone: indianPhoneSchema,
});
export type RepStartOnboardingInput = z.infer<typeof repStartOnboardingSchema>;
