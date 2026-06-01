/**
 * Checkout form Zod schema.
 *
 * Single-page checkout (Spec §B-04): contact + ship-to + shipping option.
 * Payment fields live in their own schema (P3.C051-055) so the address
 * step can ship + validate independently.
 *
 * Country is intentionally allow-listed to the same eight destinations our
 * landed-cost engine + logistics mock support today. Buyers in other
 * countries can't checkout yet — clearer than letting them through with
 * a "duties may apply" caveat we can't honor.
 *
 * Phone is optional at MVP — Western buyers often skip; carriers use it
 * only for delivery exceptions. Required becomes a backlog discussion if
 * customs partners start demanding it.
 */

import { z } from "zod";

export const CHECKOUT_COUNTRIES = ["US", "GB", "AE", "CA", "AU", "SG", "DE", "FR"] as const;
export type CheckoutCountry = (typeof CHECKOUT_COUNTRIES)[number];

export const SHIPPING_OPTIONS = ["standard", "express"] as const;
export type ShippingOption = (typeof SHIPPING_OPTIONS)[number];

export const checkoutSchema = z.object({
  contact: z.object({
    email: z
      .string()
      .trim()
      .min(1, "Email is required")
      .max(200, "That email is too long")
      .email("Use a valid email"),
    phone: z.string().trim().max(40, "That phone number is too long").optional().or(z.literal("")),
  }),
  shipTo: z.object({
    fullName: z.string().trim().min(1, "Add the recipient's name").max(120, "Name is too long"),
    line1: z.string().trim().min(1, "Add the street address").max(200, "Address is too long"),
    line2: z.string().trim().max(200, "Address is too long").optional().or(z.literal("")),
    city: z.string().trim().min(1, "Add the city").max(80, "City is too long"),
    region: z
      .string()
      .trim()
      .min(1, "Add the state, province, or region")
      .max(80, "Region is too long"),
    postalCode: z
      .string()
      .trim()
      .min(1, "Add the postal / ZIP code")
      .max(20, "Postal code is too long"),
    country: z.enum(CHECKOUT_COUNTRIES, {
      message: "Pick a supported destination",
    }),
  }),
  shippingOption: z.enum(SHIPPING_OPTIONS),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;

/**
 * Defaults the form starts with — the caller passes in the buyer's
 * detected/cookie country so the form lines up with the nav picker on
 * first paint. Email is left blank until the buyer types.
 *
 * Returning buyers (P4.C067 quick-checkout) can pass a `prefilled`
 * snapshot of their default address + email so the form lands
 * already populated — typically three clicks to checkout instead of
 * eight on the second visit.
 */
export type CheckoutPrefill = {
  email?: string;
  phone?: string;
  /** Saved-address fields. `country` is a free string so an out-of-list
   *  value (e.g. an old address from a country we've since dropped)
   *  falls through to the detected default instead of breaking the
   *  form. */
  shipTo?: {
    fullName?: string;
    line1?: string;
    line2?: string;
    city?: string;
    region?: string;
    postalCode?: string;
    country?: string;
  };
};

export function buildCheckoutDefaults(
  country: CheckoutCountry,
  prefilled?: CheckoutPrefill,
): CheckoutInput {
  const prefilledCountry = prefilled?.shipTo?.country;
  const resolvedCountry: CheckoutCountry =
    prefilledCountry && (CHECKOUT_COUNTRIES as readonly string[]).includes(prefilledCountry)
      ? (prefilledCountry as CheckoutCountry)
      : country;

  return {
    contact: {
      email: prefilled?.email ?? "",
      phone: prefilled?.phone ?? "",
    },
    shipTo: {
      fullName: prefilled?.shipTo?.fullName ?? "",
      line1: prefilled?.shipTo?.line1 ?? "",
      line2: prefilled?.shipTo?.line2 ?? "",
      city: prefilled?.shipTo?.city ?? "",
      region: prefilled?.shipTo?.region ?? "",
      postalCode: prefilled?.shipTo?.postalCode ?? "",
      country: resolvedCountry,
    },
    shippingOption: "standard",
  };
}
