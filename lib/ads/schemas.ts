/**
 * haat Ads — form schemas. Pure (shared by the request form and the server
 * action, so both reject the same input).
 */

import { z } from "zod";
import {
  AD_CHANNELS,
  AD_CONTACT_METHODS,
  AD_DURATIONS,
  AD_GOALS,
  AD_MARKETS,
  AD_MAX_PRODUCTS,
} from "./rules";

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined));

export const adRequestSchema = z
  .object({
    goal: z.enum(AD_GOALS, { message: "Choose what the campaign is for." }),
    productIds: z
      .array(z.string().uuid())
      .min(1, "Pick at least one piece to promote.")
      .max(AD_MAX_PRODUCTS, `Pick up to ${AD_MAX_PRODUCTS} pieces — focus sells.`),
    markets: z.array(z.enum(AD_MARKETS)).min(1, "Pick at least one country to reach."),
    channels: z.array(z.enum(AD_CHANNELS)).min(1, "Pick at least one place to advertise."),
    monthlyBudgetRupees: z.coerce
      .number({ message: "Enter a monthly budget in rupees." })
      .int("Use whole rupees.")
      .positive("Enter a monthly budget in rupees.")
      .max(1_00_00_000, "That's more than we can take on in one campaign — talk to us."),
    durationDays: z.coerce
      .number()
      .int()
      .refine((d) => (AD_DURATIONS as readonly number[]).includes(d), "Choose how long to run."),
    preferredStartOn: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined)),
    contactMethod: z.enum(AD_CONTACT_METHODS),
    contactPhone: optionalText(20, "Keep the number under 20 characters."),
    sellerNote: optionalText(1000, "Keep the note under 1,000 characters."),
  })
  .superRefine((d, ctx) => {
    if (d.contactMethod !== "email") {
      const digits = (d.contactPhone ?? "").replace(/\D/g, "");
      if (digits.length < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["contactPhone"],
          message: "Add the number we should call or WhatsApp.",
        });
      }
    }
  });
export type AdRequestInput = z.infer<typeof adRequestSchema>;
