"use server";

/**
 * Ambassador self-service actions — apply, manage resale links, set payout
 * details. Each one authenticates the caller itself (server actions are
 * public endpoints) and only ever touches the caller's own ambassador row.
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { encryptField } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { ambassadors, auditLogs, products, resaleLinks } from "@/lib/db/schema";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import type { Currency } from "@/lib/fx/types";
import { SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { formatCurrency } from "@/lib/i18n/format";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { foreignMinorToInrMinor } from "@/lib/payouts/batch-pure";
import { resolveClientIp } from "@/lib/security/client-ip";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getSettings } from "@/lib/settings";
import { getAmbassadorForUser } from "./queries";
import {
  AMBASSADOR_CHANNELS,
  AUDIENCE_SIZES,
  effectiveResaleMargin,
  generateAmbassadorCode,
  generateResaleCode,
} from "./rules";

export type AmbassadorFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
} | null;

function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const key = String(i.path[0] ?? "form");
    if (!out[key]) out[key] = i.message;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

const applySchema = z.object({
  displayName: z.string().trim().min(2, "Add the name buyers will see.").max(60),
  countryCode: z
    .string()
    .trim()
    .regex(/^[A-Z]{2}$/, "Pick your country."),
  city: z.string().trim().max(80).optional(),
  channels: z.array(z.enum(AMBASSADOR_CHANNELS)).min(1, "Pick at least one place you'll share."),
  audienceSize: z.enum(AUDIENCE_SIZES, { message: "Pick the closest size." }),
  profileLinks: z.string().trim().max(600).optional(),
  pitch: z
    .string()
    .trim()
    .min(30, "A couple of sentences, please — how will you introduce haat?")
    .max(1500),
  terms: z.literal(true, { message: "Please accept the ambassador terms." }),
  // Honeypot: real people never see or fill this.
  website: z.string().max(0).optional(),
});

export async function applyAsAmbassador(
  _prev: AmbassadorFormState,
  form: FormData,
): Promise<AmbassadorFormState> {
  const profile = await requireUser("/ambassadors/apply");

  const ip = resolveClientIp(await headers());
  const rl = checkRateLimit({
    namespace: "ambassador-apply",
    key: ip,
    limit: 5,
    windowSeconds: 3600,
  });
  if (!rl.ok) return { ok: false, message: "Too many attempts — try again in a little while." };

  const parsed = applySchema.safeParse({
    displayName: form.get("displayName"),
    countryCode: String(form.get("countryCode") ?? "").toUpperCase(),
    city: form.get("city") ?? undefined,
    channels: form.getAll("channels"),
    audienceSize: form.get("audienceSize"),
    profileLinks: form.get("profileLinks") ?? undefined,
    pitch: form.get("pitch"),
    terms: form.get("terms") === "on",
    website: (form.get("website") as string | null) ?? undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: "Check the highlighted fields.",
      fieldErrors: fieldErrors(parsed.error),
    };
  }

  const existing = await getAmbassadorForUser(profile.id);
  if (existing) redirect("/ambassador");

  const settings = await getSettings("ambassadors");
  const d = parsed.data;
  // Retry on the unique code index rather than pre-checking — the collision
  // window between SELECT and INSERT is what the index is for.
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = generateAmbassadorCode(d.displayName);
    try {
      await db.insert(ambassadors).values({
        userId: profile.id,
        code,
        status: settings.autoApprove ? "active" : "pending",
        approvedAt: settings.autoApprove ? new Date() : null,
        displayName: d.displayName,
        countryCode: d.countryCode,
        city: d.city || null,
        channels: d.channels,
        audienceSize: d.audienceSize,
        profileLinks: d.profileLinks || null,
        pitch: d.pitch,
        termsAcceptedAt: new Date(),
      });
      log.info({ userId: profile.id, code }, "ambassador application received");
      break;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("ambassadors_user_id_unique") || msg.includes("user_id")) {
        redirect("/ambassador");
      }
      if (attempt === 5) {
        captureException(err, { tags: { area: "ambassadors", action: "apply" } });
        return { ok: false, message: "We couldn't save your application. Please try again." };
      }
    }
  }
  revalidatePath("/ambassador");
  redirect("/ambassador");
}

// ---------------------------------------------------------------------------
// Resale links
// ---------------------------------------------------------------------------

async function requireActiveAmbassador(nextPath: string) {
  const profile = await requireUser(nextPath);
  const ambassador = await getAmbassadorForUser(profile.id);
  if (!ambassador) redirect("/ambassadors");
  return { profile, ambassador };
}

const resaleSchema = z.object({
  productId: z.string().uuid(),
  currency: z.enum(SUPPORTED_CURRENCIES),
  /** The reseller's selling price in `currency`, major units as typed. */
  sellingPrice: z.coerce.number().positive("Enter your selling price.").max(10_000_000),
  note: z.string().trim().max(240).optional(),
});

/**
 * Create or update the caller's resale price for a product. The price is
 * typed in the reseller's currency and stored as an INR margin over haat's
 * list price — so if the maker later changes their price, the reseller's
 * margin moves with it rather than being eaten.
 */
export async function saveResaleLink(
  _prev: AmbassadorFormState,
  form: FormData,
): Promise<AmbassadorFormState> {
  const { profile, ambassador } = await requireActiveAmbassador("/ambassador/resell");
  if (ambassador.status !== "active") {
    return { ok: false, message: "Resale pages open once your ambassador account is active." };
  }
  const parsed = resaleSchema.safeParse({
    productId: form.get("productId"),
    currency: form.get("currency"),
    sellingPrice: form.get("sellingPrice"),
    note: form.get("note") ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: "Check the form.", fieldErrors: fieldErrors(parsed.error) };
  }
  const { productId, currency, sellingPrice, note } = parsed.data;

  const [product] = await db
    .select({
      id: products.id,
      status: products.status,
      basePriceInr: products.basePriceInr,
      bulkOnly: products.bulkOnly,
      title: products.titleEn,
    })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  if (!product || product.status !== "published" || product.basePriceInr === null) {
    return { ok: false, message: "That piece isn't available to resell right now." };
  }
  if (product.bulkOnly) {
    return { ok: false, message: "Wholesale-only pieces can't be resold one at a time." };
  }

  // Selling price (buyer currency, major) → INR paise at the same FX
  // snapshot the storefront displays with.
  const fx = staticFxSnapshot();
  const sellingMinor = Math.round(sellingPrice * 100);
  let sellingInr: number;
  try {
    sellingInr = foreignMinorToInrMinor(sellingMinor, currency as Currency, fx);
  } catch {
    return { ok: false, message: "That currency isn't supported." };
  }
  const listInr = product.basePriceInr;
  const settings = await getSettings("ambassadors");
  const rawMargin = sellingInr - listInr;
  if (rawMargin < 0) {
    return {
      ok: false,
      fieldErrors: {
        sellingPrice: `Set at least haat's price, ${formatCurrency(convertInrMinor(listInr, currency as Currency, fx), currency as Currency, { fromMinor: true })}.`,
      },
    };
  }
  const margin = effectiveResaleMargin({
    marginInrMinor: rawMargin,
    listUnitInrMinor: listInr,
    maxMarginBps: settings.resaleMaxMarginBps,
  });
  if (margin < rawMargin) {
    const maxSelling = convertInrMinor(listInr + margin, currency as Currency, fx);
    return {
      ok: false,
      fieldErrors: {
        sellingPrice: `That's above the ceiling for this piece — the most it can be resold for is ${formatCurrency(maxSelling, currency as Currency, { fromMinor: true })}.`,
      },
    };
  }

  const [existing] = await db
    .select({ id: resaleLinks.id, code: resaleLinks.code })
    .from(resaleLinks)
    .where(and(eq(resaleLinks.ambassadorId, ambassador.id), eq(resaleLinks.productId, productId)))
    .limit(1);
  if (existing) {
    await db
      .update(resaleLinks)
      .set({ marginInrMinor: margin, note: note || null, active: true })
      .where(eq(resaleLinks.id, existing.id));
  } else {
    let created = false;
    for (let attempt = 0; attempt < 6 && !created; attempt++) {
      try {
        await db.insert(resaleLinks).values({
          ambassadorId: ambassador.id,
          productId,
          code: generateResaleCode(ambassador.code),
          marginInrMinor: margin,
          note: note || null,
        });
        created = true;
      } catch (err) {
        if (attempt === 5) {
          captureException(err, { tags: { area: "ambassadors", action: "resale-create" } });
          return { ok: false, message: "Couldn't save your resale page. Try again." };
        }
      }
    }
  }
  await db.insert(auditLogs).values({
    actorId: profile.id,
    action: existing ? "ambassador.resale_updated" : "ambassador.resale_created",
    targetType: "product",
    targetId: productId,
    payload: { marginInrMinor: margin, currency, sellingPrice },
  });
  revalidatePath("/ambassador/resell");
  return {
    ok: true,
    message: existing ? "Resale price updated." : "Your resale page is live — copy the link below.",
  };
}

export async function setResaleLinkActive(
  _prev: AmbassadorFormState,
  form: FormData,
): Promise<AmbassadorFormState> {
  const { ambassador } = await requireActiveAmbassador("/ambassador/resell");
  const id = z.string().uuid().safeParse(form.get("linkId"));
  const active = form.get("active") === "true";
  if (!id.success) return { ok: false, message: "Missing link." };
  await db
    .update(resaleLinks)
    .set({ active })
    .where(and(eq(resaleLinks.id, id.data), eq(resaleLinks.ambassadorId, ambassador.id)));
  revalidatePath("/ambassador/resell");
  return { ok: true, message: active ? "Resale page is live again." : "Resale page paused." };
}

// ---------------------------------------------------------------------------
// Payout details
// ---------------------------------------------------------------------------

const payoutSchema = z.discriminatedUnion("method", [
  z.object({
    method: z.literal("bank_in"),
    accountName: z.string().trim().min(2, "Account holder's name").max(120),
    ifsc: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "IFSC looks like ABCD0123456."),
    accountNumber: z
      .string()
      .trim()
      .regex(/^\d{6,18}$/, "Account number is 6–18 digits."),
    pan: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{5}\d{4}[A-Z]$/, "PAN looks like ABCDE1234F.")
      .optional()
      .or(z.literal("")),
  }),
  z.object({
    method: z.literal("upi"),
    accountName: z.string().trim().min(2, "Name on the UPI account").max(120),
    upiId: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/, "UPI ids look like name@bank."),
    pan: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{5}\d{4}[A-Z]$/, "PAN looks like ABCDE1234F.")
      .optional()
      .or(z.literal("")),
  }),
  z.object({
    method: z.literal("paypal"),
    accountName: z.string().trim().min(2, "Name on the PayPal account").max(120),
    paypalEmail: z.string().trim().email("Enter your PayPal email."),
  }),
]);

export async function savePayoutDetails(
  _prev: AmbassadorFormState,
  form: FormData,
): Promise<AmbassadorFormState> {
  const { profile, ambassador } = await requireActiveAmbassador("/ambassador/payouts");
  const parsed = payoutSchema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) {
    return { ok: false, message: "Check the form.", fieldErrors: fieldErrors(parsed.error) };
  }
  const d = parsed.data;
  const base = {
    payoutMethod: d.method,
    payoutAccountName: d.accountName,
    payoutIfsc: null as string | null,
    payoutAccountNumberEncrypted: null as string | null,
    payoutAccountLast4: null as string | null,
    payoutUpiId: null as string | null,
    payoutPaypalEmail: null as string | null,
    payoutDetailsUpdatedAt: new Date(),
  };
  let pan: string | null | undefined;
  if (d.method === "bank_in") {
    base.payoutIfsc = d.ifsc;
    base.payoutAccountNumberEncrypted = encryptField(d.accountNumber);
    base.payoutAccountLast4 = d.accountNumber.slice(-4);
    pan = d.pan || null;
  } else if (d.method === "upi") {
    base.payoutUpiId = d.upiId;
    pan = d.pan || null;
  } else {
    base.payoutPaypalEmail = d.paypalEmail;
  }
  await db
    .update(ambassadors)
    .set({
      ...base,
      ...(pan !== undefined ? { payoutPanEncrypted: pan ? encryptField(pan) : null } : {}),
    })
    .where(eq(ambassadors.id, ambassador.id));
  await db.insert(auditLogs).values({
    actorId: profile.id,
    action: "ambassador.payout_details_updated",
    targetType: "ambassador",
    targetId: ambassador.id,
    payload: { method: d.method },
  });
  revalidatePath("/ambassador/payouts");
  return { ok: true, message: "Payout details saved." };
}
