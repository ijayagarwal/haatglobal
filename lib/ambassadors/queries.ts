import "server-only";

/**
 * Ambassador reads — server-only.
 *
 * `loadResaleLines` is the one validator for resale-priced cart lines, used
 * by the cart view (to price them) and createOrder (to settle them), so a
 * line is priced and paid by the same rule. A link prices a line only when:
 * the programme is on, the link is active, it belongs to the product on the
 * line, and its ambassador is active. Anything else silently prices at the
 * normal haat price — a stale link must never block a checkout.
 */

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { type Ambassador, ambassadors, resaleLinks } from "@/lib/db/schema";
import { getSettings } from "@/lib/settings";
import { effectiveResaleMargin } from "./rules";

export async function getAmbassadorForUser(userId: string): Promise<Ambassador | null> {
  const [row] = await db.select().from(ambassadors).where(eq(ambassadors.userId, userId)).limit(1);
  return row ?? null;
}

export async function getAmbassadorByCode(code: string): Promise<Ambassador | null> {
  const [row] = await db
    .select()
    .from(ambassadors)
    .where(eq(ambassadors.code, code.toUpperCase()))
    .limit(1);
  return row ?? null;
}

export type ResaleLineInfo = {
  linkId: string;
  ambassadorId: string;
  ambassadorUserId: string;
  ambassadorName: string;
  /** Margin per unit actually applied (capped against the list price). */
  marginUnitInrMinor: number;
};

/**
 * Validate the resale links on a set of lines. Keyed by resale link id
 * (each line names its link); callers check the product matches.
 */
export async function loadResaleLines(
  lines: Array<{ productId: string; resaleLinkId?: string; listUnitInrMinor: number }>,
): Promise<Map<string, ResaleLineInfo>> {
  const out = new Map<string, ResaleLineInfo>();
  const ids = Array.from(
    new Set(lines.map((l) => l.resaleLinkId).filter((v): v is string => Boolean(v))),
  );
  if (ids.length === 0) return out;

  const settings = await getSettings("ambassadors");
  if (!settings.enabled) return out;

  let rows: Array<{
    id: string;
    productId: string;
    marginInrMinor: number;
    active: boolean;
    ambassadorId: string;
    ambassadorUserId: string;
    ambassadorName: string;
    ambassadorStatus: string;
  }> = [];
  try {
    rows = await db
      .select({
        id: resaleLinks.id,
        productId: resaleLinks.productId,
        marginInrMinor: resaleLinks.marginInrMinor,
        active: resaleLinks.active,
        ambassadorId: ambassadors.id,
        ambassadorUserId: ambassadors.userId,
        ambassadorName: ambassadors.displayName,
        ambassadorStatus: ambassadors.status,
      })
      .from(resaleLinks)
      .innerJoin(ambassadors, eq(ambassadors.id, resaleLinks.ambassadorId))
      .where(and(inArray(resaleLinks.id, ids), eq(resaleLinks.active, true)));
  } catch {
    // Tables not migrated yet / DB blip → no resale pricing; normal prices.
    return out;
  }

  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const line of lines) {
    if (!line.resaleLinkId) continue;
    const r = byId.get(line.resaleLinkId);
    if (!r || r.productId !== line.productId || r.ambassadorStatus !== "active") continue;
    out.set(line.resaleLinkId, {
      linkId: r.id,
      ambassadorId: r.ambassadorId,
      ambassadorUserId: r.ambassadorUserId,
      ambassadorName: r.ambassadorName,
      marginUnitInrMinor: effectiveResaleMargin({
        marginInrMinor: r.marginInrMinor,
        listUnitInrMinor: line.listUnitInrMinor,
        maxMarginBps: settings.resaleMaxMarginBps,
      }),
    });
  }
  return out;
}

/** The commission rate that applies to an ambassador. */
export function commissionBpsFor(
  ambassador: Pick<Ambassador, "commissionBpsOverride">,
  programmeBps: number,
): number {
  return ambassador.commissionBpsOverride ?? programmeBps;
}
