"use server";

/**
 * Admin actions for the GI-claim queue.
 *
 * Sellers may CLAIM a Geographical Indication on a listing (region recorded
 * on products.giTagRegion), but the brass GI stamp + the homepage "GI
 * Treasures" rail are gated on giTagCertified — which only an admin sets
 * here, after checking the appellation against the official registry. This
 * keeps the brand's GI promise honest: the stamp is never self-served.
 *
 *   verifyGiClaim   — confirms the claim → giTagCertified=true (stamp goes
 *                     live, GI ERS points awarded).
 *   dismissGiClaim  — rejects the claim → clears the region + certification.
 *
 * Both audit-log via recordProductEvent + recompute ERS (GI is a scored
 * input).
 */

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { products } from "@/lib/db/schema";
import { recomputeAndPersistErs } from "@/lib/listing/export-readiness-write";
import { recordProductEvent } from "@/lib/seller/audit";

async function loadGiClaim(productId: string) {
  const [row] = await db
    .select({
      id: products.id,
      giTagRegion: products.giTagRegion,
      giTagCertified: products.giTagCertified,
    })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  return row;
}

export async function verifyGiClaim(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const productId = String(formData.get("productId") ?? "");
  if (!productId) redirect("/admin/gi-claims");
  const row = await loadGiClaim(productId);
  if (!row || !row.giTagRegion) redirect("/admin/gi-claims");

  await db.update(products).set({ giTagCertified: true }).where(eq(products.id, row.id));

  await recomputeAndPersistErs(row.id).catch((e) =>
    console.error("ERS recompute after GI verify", e),
  );

  await recordProductEvent({
    actorId: admin.id,
    productId: row.id,
    action: "product.gi_verified",
    payload: { region: row.giTagRegion },
  }).catch((e) => console.error("audit log failed for product.gi_verified", e));

  redirect("/admin/gi-claims");
}

export async function dismissGiClaim(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const productId = String(formData.get("productId") ?? "");
  if (!productId) redirect("/admin/gi-claims");
  const row = await loadGiClaim(productId);
  if (!row) redirect("/admin/gi-claims");

  await db
    .update(products)
    .set({ giTagCertified: false, giTagRegion: null })
    .where(eq(products.id, row.id));

  await recomputeAndPersistErs(row.id).catch((e) =>
    console.error("ERS recompute after GI dismiss", e),
  );

  await recordProductEvent({
    actorId: admin.id,
    productId: row.id,
    action: "product.gi_dismissed",
    payload: { region: row.giTagRegion },
  }).catch((e) => console.error("audit log failed for product.gi_dismissed", e));

  redirect("/admin/gi-claims");
}
