/**
 * Card input Zod schema.
 *
 * Validates *format* only — provider does the real auth. Numbers are
 * digit-normalised (spaces stripped) so the buyer can type or paste freely.
 * Expiry expects MM/YY; we expand the 2-digit year to 4-digit (20YY)
 * because the PaymentMethodInput contract takes 4-digit year.
 *
 * Card number range 12–19 digits matches the PCI BIN length window. Luhn is
 * NOT checked here — the mock provider does it (so we can also let test
 * cards through without forcing them past Luhn).
 */

import { z } from "zod";

const DIGITS_ONLY = /^[0-9]+$/;

export const cardSchema = z
  .object({
    holderName: z.string().trim().min(1, "Name on card is required").max(120, "Name is too long"),
    cardNumber: z
      .string()
      .transform((s) => s.replace(/\s+/g, ""))
      .pipe(
        z
          .string()
          .regex(DIGITS_ONLY, "Card number must be digits only")
          .min(12, "Card number is too short")
          .max(19, "Card number is too long"),
      ),
    expiry: z
      .string()
      .trim()
      .regex(/^(0[1-9]|1[0-2])\s*\/\s*([0-9]{2})$/, "Use MM/YY"),
    cvc: z
      .string()
      .trim()
      .regex(/^[0-9]{3,4}$/, "CVC is 3 or 4 digits"),
    postalCode: z
      .string()
      .trim()
      .min(3, "Postal / ZIP code is required")
      .max(20, "Postal code is too long"),
  })
  .transform((c) => {
    const m = c.expiry.match(/^(0[1-9]|1[0-2])\s*\/\s*([0-9]{2})$/);
    const month = m ? Number.parseInt(m[1], 10) : 0;
    const year = m ? 2000 + Number.parseInt(m[2], 10) : 0;
    return {
      holderName: c.holderName,
      cardNumber: c.cardNumber,
      expMonth: month,
      expYear: year,
      cvc: c.cvc,
      postalCode: c.postalCode,
    };
  })
  .refine((c) => isExpiryFuture(c.expMonth, c.expYear), {
    path: ["expiry"],
    message: "That card has expired",
  });

export type CardInput = z.infer<typeof cardSchema>;

export function isExpiryFuture(month: number, year: number, now: Date = new Date()): boolean {
  if (month < 1 || month > 12 || year < 2000) return false;
  // Card is valid through the LAST day of the expiry month. Easiest check:
  // construct the FIRST day of the NEXT month and compare with `now`.
  const firstOfNextMonth =
    month === 12 ? new Date(Date.UTC(year + 1, 0, 1)) : new Date(Date.UTC(year, month, 1));
  return firstOfNextMonth.getTime() > now.getTime();
}
