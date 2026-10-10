"use server";

/**
 * Admin actions for the ambassador programme. Each re-checks requireAdmin,
 * validates, audit-logs, and returns { ok, message } for the console.
 */

import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { ambassadorEarnings, ambassadorPayouts, ambassadors, auditLogs } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/i18n/format";
import { createNotification } from "@/lib/notifications/create";
import { getSettings } from "@/lib/settings";
import { bpsLabel } from "@/lib/settings/schema";

export type AdminAmbassadorState = { ok: boolean; message?: string } | null;

const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

function refresh(id?: string) {
  revalidatePath("/admin/ambassadors");
  revalidatePath("/admin/ambassadors/payouts");
  if (id) revalidatePath(`/admin/ambassadors/${id}`);
}

const decideSchema = z.object({
  ambassadorId: z.string().uuid(),
  decision: z.enum(["approve", "reject", "pause", "resume"]),
  message: z.string().trim().max(600).optional(),
  note: z.string().trim().max(1000).optional(),
});

export async function decideAmbassador(
  _prev: AdminAmbassadorState,
  form: FormData,
): Promise<AdminAmbassadorState> {
  const admin = await requireAdmin("/admin/ambassadors");
  const parsed = decideSchema.safeParse({
    ambassadorId: form.get("ambassadorId"),
    decision: form.get("decision"),
    message: form.get("message") || undefined,
    note: form.get("note") || undefined,
  });
  if (!parsed.success) return { ok: false, message: "Pick a decision." };
  const { ambassadorId, decision, message, note } = parsed.data;
  if ((decision === "reject" || decision === "pause") && !message) {
    return { ok: false, message: "Write a short message to the ambassador explaining why." };
  }

  const [current] = await db
    .select({ status: ambassadors.status, userId: ambassadors.userId })
    .from(ambassadors)
    .where(eq(ambassadors.id, ambassadorId))
    .limit(1);
  if (!current) return { ok: false, message: "Ambassador not found." };

  const next =
    decision === "approve" || decision === "resume"
      ? "active"
      : decision === "reject"
        ? "rejected"
        : "paused";
  await db
    .update(ambassadors)
    .set({
      status: next,
      approvedAt: decision === "approve" ? new Date() : undefined,
      reviewedByUserId: admin.id,
      adminNote: note ?? undefined,
      messageToAmbassador: message ?? (next === "active" ? null : undefined),
    })
    .where(eq(ambassadors.id, ambassadorId));
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: `ambassador.${decision}`,
    targetType: "ambassador",
    targetId: ambassadorId,
    payload: { from: current.status, to: next, message: message ?? null, note: note ?? null },
  });

  const title =
    next === "active"
      ? decision === "approve"
        ? "Welcome — you're an Ambassador of haat"
        : "Your ambassador account is active again"
      : next === "rejected"
        ? "About your ambassador application"
        : "Your ambassador account is paused";
  void createNotification({
    userId: current.userId,
    kind: "ambassador_status",
    title,
    body:
      message ??
      (next === "active"
        ? "Your links are live. Open your studio to start sharing."
        : "Open your studio for details."),
    href: "/ambassador",
  });

  refresh(ambassadorId);
  return { ok: true, message: `Marked ${next}. The ambassador has been notified.` };
}

const overrideSchema = z.object({
  ambassadorId: z.string().uuid(),
  percent: z
    .string()
    .trim()
    .regex(/^$|^\d{1,2}(\.\d{1,2})?$/, "Enter a percentage like 15 or 12.5, or leave blank."),
});

export async function setCommissionOverride(
  _prev: AdminAmbassadorState,
  form: FormData,
): Promise<AdminAmbassadorState> {
  const admin = await requireAdmin("/admin/ambassadors");
  const parsed = overrideSchema.safeParse({
    ambassadorId: form.get("ambassadorId"),
    percent: String(form.get("percent") ?? ""),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const bps = parsed.data.percent === "" ? null : Math.round(Number(parsed.data.percent) * 100);
  const pricing = await getSettings("pricing");
  if (bps !== null && bps > pricing.markupBps) {
    return {
      ok: false,
      message: `A commission above haat's ${bpsLabel(pricing.markupBps)} margin would lose money on every sale.`,
    };
  }
  await db
    .update(ambassadors)
    .set({ commissionBpsOverride: bps })
    .where(eq(ambassadors.id, parsed.data.ambassadorId));
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "ambassador.commission_override",
    targetType: "ambassador",
    targetId: parsed.data.ambassadorId,
    payload: { bps },
  });
  refresh(parsed.data.ambassadorId);
  return {
    ok: true,
    message:
      bps === null
        ? "Back on the programme rate."
        : `Commission set to ${bpsLabel(bps)} for future orders.`,
  };
}

const adjustmentSchema = z.object({
  ambassadorId: z.string().uuid(),
  amountRupees: z.coerce
    .number()
    .refine((n) => n !== 0, "Enter a non-zero amount.")
    .refine((n) => Math.abs(n) <= 1_000_000, "That's too large for an adjustment."),
  note: z.string().trim().min(8, "Explain the adjustment — the ambassador sees this.").max(300),
});

/** A manual credit (or debit, if negative) — confirmed immediately. */
export async function addAmbassadorAdjustment(
  _prev: AdminAmbassadorState,
  form: FormData,
): Promise<AdminAmbassadorState> {
  const admin = await requireAdmin("/admin/ambassadors");
  const parsed = adjustmentSchema.safeParse({
    ambassadorId: form.get("ambassadorId"),
    amountRupees: form.get("amountRupees"),
    note: form.get("note"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const amount = Math.round(parsed.data.amountRupees * 100);
  await db.insert(ambassadorEarnings).values({
    ambassadorId: parsed.data.ambassadorId,
    kind: "adjustment",
    amountInrMinor: amount,
    status: "approved",
    approvedAt: new Date(),
    note: parsed.data.note,
  });
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "ambassador.adjustment",
    targetType: "ambassador",
    targetId: parsed.data.ambassadorId,
    payload: { amountInrMinor: amount, note: parsed.data.note },
  });
  refresh(parsed.data.ambassadorId);
  return { ok: true, message: `${amount > 0 ? "Credited" : "Debited"} ${inr(Math.abs(amount))}.` };
}

const payoutSchema = z.object({
  ambassadorId: z.string().uuid(),
  reference: z.string().trim().min(4, "Enter the transfer reference (UTR / PayPal id).").max(80),
  paidOn: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the payment date."),
  tdsRupees: z.coerce.number().min(0).max(1_000_000).default(0),
  paidCurrency: z
    .string()
    .trim()
    .regex(/^$|^[A-Z]{3}$/)
    .optional(),
  paidAmount: z.coerce.number().min(0).max(10_000_000).optional(),
  notes: z.string().trim().max(500).optional(),
});

/**
 * Record a payout an admin has made: settles every confirmed, unpaid
 * earning in one guarded transaction (a double submit can't pay twice).
 */
export async function recordAmbassadorPayout(
  _prev: AdminAmbassadorState,
  form: FormData,
): Promise<AdminAmbassadorState> {
  const admin = await requireAdmin("/admin/ambassadors/payouts");
  const parsed = payoutSchema.safeParse({
    ambassadorId: form.get("ambassadorId"),
    reference: form.get("reference"),
    paidOn: form.get("paidOn"),
    tdsRupees: form.get("tdsRupees") || 0,
    paidCurrency: (form.get("paidCurrency") as string | null)?.toUpperCase() || undefined,
    paidAmount: form.get("paidAmount") || undefined,
    notes: form.get("notes") || undefined,
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const d = parsed.data;

  const [amb] = await db
    .select({ id: ambassadors.id, userId: ambassadors.userId, method: ambassadors.payoutMethod })
    .from(ambassadors)
    .where(eq(ambassadors.id, d.ambassadorId))
    .limit(1);
  if (!amb) return { ok: false, message: "Ambassador not found." };
  if (!amb.method)
    return { ok: false, message: "This ambassador hasn't added payout details yet." };

  const due = await db
    .select({ id: ambassadorEarnings.id, amount: ambassadorEarnings.amountInrMinor })
    .from(ambassadorEarnings)
    .where(
      and(
        eq(ambassadorEarnings.ambassadorId, amb.id),
        eq(ambassadorEarnings.status, "approved"),
        isNull(ambassadorEarnings.payoutId),
      ),
    );
  const gross = due.reduce((s, e) => s + e.amount, 0);
  if (due.length === 0 || gross <= 0) {
    return { ok: false, message: "Nothing confirmed and unpaid for this ambassador." };
  }
  const tds = Math.round(d.tdsRupees * 100);
  if (tds >= gross) return { ok: false, message: "TDS can't be more than the payout." };

  const ids = due.map((e) => e.id);
  try {
    await db.transaction(async (tx) => {
      const [payout] = await tx
        .insert(ambassadorPayouts)
        .values({
          ambassadorId: amb.id,
          amountInrMinor: gross,
          tdsInrMinor: tds,
          method: amb.method as "bank_in" | "upi" | "paypal",
          reference: d.reference,
          paidCurrency: d.paidCurrency || null,
          paidAmountMinor: d.paidAmount !== undefined ? Math.round(d.paidAmount * 100) : null,
          notes: d.notes ?? null,
          paidAt: new Date(`${d.paidOn}T12:00:00Z`),
          createdByUserId: admin.id,
          earningIds: ids,
        })
        .returning({ id: ambassadorPayouts.id });
      if (!payout) throw new Error("payout insert returned no row");
      const settled = await tx
        .update(ambassadorEarnings)
        .set({ status: "paid", payoutId: payout.id })
        .where(
          and(
            inArray(ambassadorEarnings.id, ids),
            eq(ambassadorEarnings.status, "approved"),
            isNull(ambassadorEarnings.payoutId),
          ),
        )
        .returning({ id: ambassadorEarnings.id });
      if (settled.length !== ids.length) throw new Error("earnings changed underneath the payout");
      await tx.insert(auditLogs).values({
        actorId: admin.id,
        action: "ambassador.payout_recorded",
        targetType: "ambassador",
        targetId: amb.id,
        payload: { payoutId: payout.id, gross, tds, reference: d.reference, earnings: ids.length },
      });
    });
  } catch {
    return { ok: false, message: "Those earnings just changed — refresh and try again." };
  }

  void createNotification({
    userId: amb.userId,
    kind: "ambassador_payout",
    title: `${inr(gross - tds)} is on its way to you`,
    body: `Reference ${d.reference}${tds > 0 ? ` · ${inr(tds)} TDS deducted` : ""}`,
    href: "/ambassador/payouts",
  });
  refresh(amb.id);
  return {
    ok: true,
    message: `Recorded ${inr(gross - tds)} paid (${ids.length} earnings settled).`,
  };
}
