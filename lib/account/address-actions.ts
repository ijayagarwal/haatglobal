"use server";

/**
 * Address book server actions (P3.C087).
 *
 *   createAddress     — insert; if it's the first one, mark default automatically.
 *   updateAddress     — edit fields in place.
 *   deleteAddress     — remove. If the deleted row was default and others remain,
 *                       promote the most-recently-created remaining row.
 *   setDefaultAddress — atomic flip: clears every other default, sets the
 *                       target true, inside one transaction.
 *
 * Country is allow-listed to the same eight destinations the landed-cost
 * engine + checkout schema support. Other countries can't be saved here
 * because they can't be shipped to today — saving them would let a buyer
 * "default" an address they then can't check out with.
 */

import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { CHECKOUT_COUNTRIES } from "@/lib/checkout/schema";
import { db } from "@/lib/db/client";
import { buyerAddresses } from "@/lib/db/schema";

const addressSchema = z.object({
  label: z.string().trim().max(60).optional().or(z.literal("")),
  fullName: z.string().trim().min(1, "Recipient name is required").max(120, "Name is too long"),
  line1: z.string().trim().min(1, "Street address is required").max(200, "Address is too long"),
  line2: z.string().trim().max(200).optional().or(z.literal("")),
  city: z.string().trim().min(1, "City is required").max(80, "City is too long"),
  region: z.string().trim().min(1, "State / region is required").max(80, "Region is too long"),
  postalCode: z
    .string()
    .trim()
    .min(1, "Postal / ZIP code is required")
    .max(20, "Postal code is too long"),
  country: z.enum(CHECKOUT_COUNTRIES),
});

const updateSchema = addressSchema.extend({ id: z.string().uuid() });
const idSchema = z.object({ id: z.string().uuid() });

export type AddressResult =
  | { ok: true; id?: string }
  | { ok: false; reason: "invalid" | "not_found"; message: string };

export async function createAddress(input: unknown): Promise<AddressResult> {
  const parsed = addressSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid",
      message: parsed.error.issues[0]?.message ?? "Some address fields look off.",
    };
  }
  const profile = await requireUser("/account/addresses");
  const existing = await db
    .select({ id: buyerAddresses.id })
    .from(buyerAddresses)
    .where(eq(buyerAddresses.userId, profile.id))
    .limit(1);
  const isFirst = existing.length === 0;
  const [created] = await db
    .insert(buyerAddresses)
    .values({
      userId: profile.id,
      label: parsed.data.label || null,
      fullName: parsed.data.fullName,
      line1: parsed.data.line1,
      line2: parsed.data.line2 || null,
      city: parsed.data.city,
      region: parsed.data.region,
      postalCode: parsed.data.postalCode,
      country: parsed.data.country,
      isDefault: isFirst,
    })
    .returning({ id: buyerAddresses.id });
  revalidatePath("/account/addresses");
  return { ok: true, id: created.id };
}

export async function updateAddress(input: unknown): Promise<AddressResult> {
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid",
      message: parsed.error.issues[0]?.message ?? "Some address fields look off.",
    };
  }
  const profile = await requireUser("/account/addresses");
  const result = await db
    .update(buyerAddresses)
    .set({
      label: parsed.data.label || null,
      fullName: parsed.data.fullName,
      line1: parsed.data.line1,
      line2: parsed.data.line2 || null,
      city: parsed.data.city,
      region: parsed.data.region,
      postalCode: parsed.data.postalCode,
      country: parsed.data.country,
    })
    .where(and(eq(buyerAddresses.id, parsed.data.id), eq(buyerAddresses.userId, profile.id)))
    .returning({ id: buyerAddresses.id });
  if (result.length === 0) {
    return { ok: false, reason: "not_found", message: "Address not found." };
  }
  revalidatePath("/account/addresses");
  return { ok: true };
}

export async function deleteAddress(input: unknown): Promise<AddressResult> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", message: "Bad id." };
  const profile = await requireUser("/account/addresses");
  // If the row we're deleting was the default + others remain, promote the
  // most-recently-created remaining one. Single transaction to avoid the
  // "no default" gap.
  await db.transaction(async (tx) => {
    const [target] = await tx
      .select({ id: buyerAddresses.id, isDefault: buyerAddresses.isDefault })
      .from(buyerAddresses)
      .where(and(eq(buyerAddresses.id, parsed.data.id), eq(buyerAddresses.userId, profile.id)))
      .limit(1);
    if (!target) return;
    await tx.delete(buyerAddresses).where(eq(buyerAddresses.id, target.id));
    if (target.isDefault) {
      const [next] = await tx
        .select({ id: buyerAddresses.id })
        .from(buyerAddresses)
        .where(eq(buyerAddresses.userId, profile.id))
        .orderBy(desc(buyerAddresses.createdAt))
        .limit(1);
      if (next) {
        await tx
          .update(buyerAddresses)
          .set({ isDefault: true })
          .where(eq(buyerAddresses.id, next.id));
      }
    }
  });
  revalidatePath("/account/addresses");
  return { ok: true };
}

export async function setDefaultAddress(input: unknown): Promise<AddressResult> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", message: "Bad id." };
  const profile = await requireUser("/account/addresses");
  await db.transaction(async (tx) => {
    await tx
      .update(buyerAddresses)
      .set({ isDefault: false })
      .where(eq(buyerAddresses.userId, profile.id));
    await tx
      .update(buyerAddresses)
      .set({ isDefault: true })
      .where(and(eq(buyerAddresses.id, parsed.data.id), eq(buyerAddresses.userId, profile.id)));
  });
  revalidatePath("/account/addresses");
  return { ok: true };
}
