/**
 * Seller-onboarding form schemas (Zod). Step 1 (account) here; later steps
 * (business basics, identity, GST/IEC, bank) land in Phase 2.
 */

import { z } from "zod";
import { emailSchema, passwordSchema } from "@/lib/auth/schemas";

export const sellerAccountSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  acceptTerms: z.literal(true, {
    message: "Please accept the Seller Terms to continue",
  }),
});

export type SellerAccountInput = z.infer<typeof sellerAccountSchema>;
