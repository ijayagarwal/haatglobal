"use server";

/**
 * Seller compliance mark-as-done action — Plan P5.C078.
 *
 * Three items the seller self-attests:
 *   • lut           — flips sellers.gstLutOnFile
 *   • ad_code       — captures the AD code text + sets a length guard
 *   • fema_bank     — flips sellers.bankFemaReady
 *
 * IEC + GST are NOT settable here — those flow through the signup
 * KYC mocks (P2.C021-025). The action rejects any attempt to flip
 * them via this path.
 *
 * Toggling supported: passing done=false clears the boolean (the
 * "I changed my mind" path on a checkbox UI).
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

export type ComplianceActionState = {
  ok: boolean;
  message?: string;
};

const MARKABLE_ITEMS = ["lut", "ad_code", "fema_bank"] as const;
type MarkableItem = (typeof MARKABLE_ITEMS)[number];

const schema = z.object({
  item: z.enum(MARKABLE_ITEMS),
  done: z.coerce.boolean(),
  /** Required when item === "ad_code". Banks issue a 14-char
   *  alphanumeric code; we accept 6-30 chars to stay flexible
   *  on branch-specific formats. */
  adCode: z
    .string()
    .max(30)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined)),
});

export async function markComplianceItem(
  _prev: ComplianceActionState | undefined,
  form: FormData,
): Promise<ComplianceActionState> {
  const profile = await requireSeller("/seller/compliance");

  const parsed = schema.safeParse({
    item: form.get("item"),
    done: form.get("done") === "true",
    adCode: form.get("adCode") ?? undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the form.",
    };
  }
  const input = parsed.data;

  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) {
    return { ok: false, message: "Finish your signup first." };
  }

  // AD code item needs an actual code when flipping done.
  if (input.item === "ad_code" && input.done && (!input.adCode || input.adCode.length < 6)) {
    return {
      ok: false,
      message: "AD code looks short — paste the full code your bank issued.",
    };
  }

  const updates = updatesFor(input.item, input.done, input.adCode);
  if (!updates) {
    return { ok: false, message: "Couldn't apply this update." };
  }

  try {
    await db.update(sellers).set(updates).where(eq(sellers.id, seller.id));
  } catch (err) {
    captureException(err, {
      area: "seller",
      action: "compliance-mark",
      sellerId: seller.id,
      item: input.item,
    });
    return { ok: false, message: "Couldn't save — please try again." };
  }

  log.info(
    { sellerId: seller.id, item: input.item, done: input.done },
    "seller compliance item updated",
  );

  revalidatePath("/seller/compliance");
  return {
    ok: true,
    message: input.done ? "Marked done." : "Cleared.",
  };
}

function updatesFor(
  item: MarkableItem,
  done: boolean,
  adCode: string | undefined,
): Partial<typeof sellers.$inferInsert> | null {
  if (item === "lut") {
    return { gstLutOnFile: done };
  }
  if (item === "fema_bank") {
    return { bankFemaReady: done };
  }
  if (item === "ad_code") {
    if (done) {
      if (!adCode || adCode.length < 6) {
        return null; // require a code to flip on
      }
      return { adCode };
    }
    return { adCode: null };
  }
  return null;
}
