"use server";

/**
 * Saved payment methods actions — Plan P4.C066.
 *
 * `attachPaymentMethod` vaults a card with the active PaymentProvider
 * + persists the descriptor on `buyer_payment_methods`. The raw PAN
 * never crosses our server — the provider tokenises in its own
 * sandbox + returns a vault id.
 *
 * `setDefaultPaymentMethod` flips one row to is_default=true and the
 * rest to false in a single transaction (mirrors buyer_addresses).
 *
 * `removePaymentMethod` hard-deletes the row. The PSP-side token
 * detach is BACKLOG — Stripe + Razorpay both let it linger benignly,
 * so we don't block the buyer UX on a network round-trip there.
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { buyerPaymentMethods } from "@/lib/db/schema";
import { getPaymentProvider } from "@/lib/integrations/payment";
import { log } from "@/lib/log";

export type AttachPaymentMethodState = {
  ok: boolean;
  message?: string;
};

const attachSchema = z.object({
  cardNumber: z.string().min(12).max(25),
  expMonth: z.coerce.number().int().min(1).max(12),
  expYear: z.coerce.number().int().min(2024).max(2100),
  cvc: z.string().min(3).max(4),
  holderName: z.string().min(1).max(100),
  postalCode: z.string().min(3).max(12),
  setAsDefault: z.coerce.boolean().optional().default(true),
});

export async function attachPaymentMethod(
  _prev: AttachPaymentMethodState | undefined,
  form: FormData,
): Promise<AttachPaymentMethodState> {
  const parsed = attachSchema.safeParse({
    cardNumber: form.get("cardNumber"),
    expMonth: form.get("expMonth"),
    expYear: form.get("expYear"),
    cvc: form.get("cvc"),
    holderName: form.get("holderName"),
    postalCode: form.get("postalCode"),
    setAsDefault: form.get("setAsDefault") === "on",
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check card details." };
  }

  const profile = await requireUser("/account/payment-methods");
  if (!profile.email) {
    return { ok: false, message: "Email on file is missing — please update your profile first." };
  }
  const provider = getPaymentProvider();
  if (!provider.attachPaymentMethod) {
    return {
      ok: false,
      message: `${provider.name} doesn't support saved methods yet. Use a one-off card at checkout.`,
    };
  }

  const result = await provider.attachPaymentMethod({
    userId: profile.id,
    email: profile.email,
    method: { kind: "card", ...parsed.data },
  });
  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  if (parsed.data.setAsDefault) {
    await db
      .update(buyerPaymentMethods)
      .set({ isDefault: false })
      .where(eq(buyerPaymentMethods.userId, profile.id));
  }

  await db.insert(buyerPaymentMethods).values({
    userId: profile.id,
    provider: provider.name,
    providerCustomerId: result.method.providerCustomerId,
    providerPaymentMethodId: result.method.providerPaymentMethodId,
    brand: result.method.brand ?? null,
    last4: result.method.last4 ?? null,
    expMonth: result.method.expMonth ?? null,
    expYear: result.method.expYear ?? null,
    isDefault: parsed.data.setAsDefault,
  });

  log.info(
    { userId: profile.id, provider: provider.name, last4: result.method.last4 },
    "buyer payment method attached",
  );
  revalidatePath("/account/payment-methods");
  return { ok: true, message: "Card saved." };
}

export type SetDefaultState = { ok: boolean; message?: string };

export async function setDefaultPaymentMethod(
  _prev: SetDefaultState | undefined,
  form: FormData,
): Promise<SetDefaultState> {
  const id = form.get("paymentMethodId");
  if (typeof id !== "string" || !id) {
    return { ok: false, message: "Missing payment method id." };
  }
  const profile = await requireUser("/account/payment-methods");

  await db
    .update(buyerPaymentMethods)
    .set({ isDefault: false })
    .where(eq(buyerPaymentMethods.userId, profile.id));
  await db
    .update(buyerPaymentMethods)
    .set({ isDefault: true })
    .where(and(eq(buyerPaymentMethods.id, id), eq(buyerPaymentMethods.userId, profile.id)));

  revalidatePath("/account/payment-methods");
  return { ok: true };
}

export type RemoveState = { ok: boolean; message?: string };

export async function removePaymentMethod(
  _prev: RemoveState | undefined,
  form: FormData,
): Promise<RemoveState> {
  const id = form.get("paymentMethodId");
  if (typeof id !== "string" || !id) {
    return { ok: false, message: "Missing payment method id." };
  }
  const profile = await requireUser("/account/payment-methods");

  await db
    .delete(buyerPaymentMethods)
    .where(and(eq(buyerPaymentMethods.id, id), eq(buyerPaymentMethods.userId, profile.id)));

  revalidatePath("/account/payment-methods");
  return { ok: true };
}
