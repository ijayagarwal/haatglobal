"use server";

/**
 * Admin CRUD for discount codes.
 *
 * Codes are created and retired here, never edited into a different offer:
 * once redemptions exist, mutating the value would make the redemption
 * history lie about what buyers were given. Deactivating and issuing a
 * replacement keeps the ledger honest.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { discountCodes } from "@/lib/db/schema";
import { SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { normalizeCode } from "./discount-math";

export type OfferActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
};

const optionalInt = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v !== "" ? Number.parseInt(v, 10) : undefined))
  .refine((v) => v === undefined || (Number.isFinite(v) && v >= 0), "Use a whole number.");

const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v !== "" ? new Date(v) : undefined))
  .refine((v) => v === undefined || !Number.isNaN(v.getTime()), "That date didn't parse.");

const createSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3, "Codes are at least 3 characters.")
      .max(32, "Keep codes under 32 characters.")
      .regex(/^[A-Za-z0-9_-]+$/, "Letters, numbers, hyphen and underscore only."),
    description: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((v) => (v && v !== "" ? v : undefined)),
    kind: z.enum(["percent", "fixed"]),
    value: z.coerce.number().int().positive("Value must be greater than zero."),
    currency: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v && v !== "" ? v.toUpperCase() : undefined)),
    minSubtotalMinor: optionalInt,
    maxDiscountMinor: optionalInt,
    startsAt: optionalDate,
    endsAt: optionalDate,
    maxRedemptions: optionalInt,
    perUserLimit: z.coerce.number().int().min(1).max(100).default(1),
    newBuyersOnly: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.kind === "percent" && data.value > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["value"],
        message: "A percent discount can't exceed 100.",
      });
    }
    // A fixed amount without a currency would apply its face value to every
    // currency — "500 off" becoming $500 instead of ₹500.
    if (data.kind === "fixed") {
      if (!data.currency) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["currency"],
          message: "Pick the currency this amount is in.",
        });
      } else if (!(SUPPORTED_CURRENCIES as readonly string[]).includes(data.currency)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["currency"],
          message: "That isn't a currency we settle in.",
        });
      }
    }
    if (data.startsAt && data.endsAt && data.endsAt <= data.startsAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endsAt"],
        message: "The end date has to be after the start.",
      });
    }
  });

export async function createDiscountCode(
  _prev: OfferActionState | undefined,
  form: FormData,
): Promise<OfferActionState> {
  await requireAdmin("/admin/offers");

  const str = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };
  const parsed = createSchema.safeParse({
    code: str("code"),
    description: str("description"),
    kind: str("kind"),
    value: str("value"),
    currency: str("currency"),
    minSubtotalMinor: str("minSubtotalMinor"),
    maxDiscountMinor: str("maxDiscountMinor"),
    startsAt: str("startsAt"),
    endsAt: str("endsAt"),
    maxRedemptions: str("maxRedemptions"),
    perUserLimit: str("perUserLimit") || "1",
    newBuyersOnly: form.get("newBuyersOnly") != null,
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors };
  }
  const data = parsed.data;
  const code = normalizeCode(data.code);

  try {
    await db.insert(discountCodes).values({
      code,
      description: data.description ?? null,
      kind: data.kind,
      value: data.value,
      currency: data.kind === "fixed" ? (data.currency ?? null) : null,
      minSubtotalMinor: data.minSubtotalMinor ?? null,
      maxDiscountMinor: data.maxDiscountMinor ?? null,
      startsAt: data.startsAt ?? null,
      endsAt: data.endsAt ?? null,
      maxRedemptions: data.maxRedemptions ?? null,
      perUserLimit: data.perUserLimit,
      newBuyersOnly: data.newBuyersOnly,
      active: true,
    });
  } catch (err) {
    // The unique index is the real guard against duplicates.
    if (String(err).includes("discount_codes_code_idx") || String(err).includes("unique")) {
      return { ok: false, fieldErrors: { code: "That code already exists." } };
    }
    captureException(err, { area: "offers", action: "create-code" });
    return { ok: false, message: "Couldn't create that code — please try again." };
  }

  log.info({ code, kind: data.kind, value: data.value }, "discount code created");
  revalidatePath("/admin/offers");
  return { ok: true, message: `${code} is live.` };
}

/**
 * Retire or revive a code. Deactivating leaves every past redemption intact —
 * the history of what buyers were actually given must not change.
 */
export async function setDiscountCodeActive(formData: FormData): Promise<void> {
  await requireAdmin("/admin/offers");
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;

  try {
    await db.update(discountCodes).set({ active }).where(eq(discountCodes.id, id));
    log.info({ id, active }, "discount code toggled");
  } catch (err) {
    captureException(err, { area: "offers", action: "toggle-code" });
  }
  revalidatePath("/admin/offers");
}
