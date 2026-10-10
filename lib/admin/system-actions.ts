"use server";

/**
 * /admin/system levers that aren't payouts: reprice the catalogue to the
 * current margin, and approve any ambassador earnings whose escrow has
 * already released. Both are idempotent and safe to run any time.
 */

import { revalidatePath } from "next/cache";
import { approvePendingForReleasedHolds } from "@/lib/ambassadors/lifecycle";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { auditLogs } from "@/lib/db/schema";
import { repriceCatalogue } from "@/lib/pricing/reprice";
import { currentMarkupBps } from "@/lib/settings";

export type SystemActionState = { ok: boolean; message?: string } | null;

export async function runRepriceNow(
  _prev: SystemActionState,
  _form: FormData,
): Promise<SystemActionState> {
  const admin = await requireAdmin("/admin/system");
  const bps = await currentMarkupBps();
  const s = await repriceCatalogue(bps);
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "pricing.catalogue_repriced",
    payload: { markupBps: bps, ...s, manual: true },
  });
  revalidatePath("/", "layout");
  return {
    ok: true,
    message:
      s.productsRepriced + s.variantsRepriced + s.productsAdopted === 0
        ? "Every list price already matches the margin."
        : `Repriced ${s.productsRepriced} products and ${s.variantsRepriced} variants (${s.productsAdopted} legacy rows adopted).`,
  };
}

export async function runEarningsSweepNow(
  _prev: SystemActionState,
  _form: FormData,
): Promise<SystemActionState> {
  const admin = await requireAdmin("/admin/system");
  const approved = await approvePendingForReleasedHolds();
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "ambassador.earnings_sweep",
    payload: { approved },
  });
  revalidatePath("/admin/ambassadors");
  return {
    ok: true,
    message: approved === 0 ? "Nothing to approve." : `${approved} earnings approved.`,
  };
}
