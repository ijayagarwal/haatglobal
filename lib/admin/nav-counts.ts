import "server-only";

/**
 * Queue depths for the admin sidebar badges and the dashboard's
 * "needs attention" list — one place, so the two never disagree.
 *
 * Each count is independent and failure-tolerant: a count whose table
 * doesn't exist yet (a migration not applied) or that errors simply reads
 * as null, and the badge hides. An admin shell that 500s because a badge
 * query failed is worse than a missing badge.
 */

import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { rowsOf } from "@/lib/db/rows";
import { log } from "@/lib/log";

export type AdminQueueCounts = {
  sellersToVerify: number | null;
  listingsInReview: number | null;
  giClaims: number | null;
  refundsOpen: number | null;
  supportOpen: number | null;
  payoutsReady: number | null;
  taxonomyProposals: number | null;
  foundingNew: number | null;
  ambassadorApplications: number | null;
  ambassadorPayoutsDue: number | null;
  /** haat Ads: new requests to plan + approved plans waiting to launch. */
  adRequests: number | null;
};

async function count(label: string, query: ReturnType<typeof sql>): Promise<number | null> {
  try {
    const rows = rowsOf<{ n: number | string }>(await db.execute(query));
    const n = rows[0]?.n;
    return n === undefined || n === null ? 0 : Number(n);
  } catch (err) {
    log.warn(
      { label, err: err instanceof Error ? err.message : String(err) },
      "admin count failed",
    );
    return null;
  }
}

export async function loadAdminQueueCounts(): Promise<AdminQueueCounts> {
  const [
    sellersToVerify,
    listingsInReview,
    giClaims,
    refundsOpen,
    supportOpen,
    payoutsReady,
    taxonomyProposals,
    foundingNew,
    ambassadorApplications,
    ambassadorPayoutsDue,
    adRequests,
  ] = await Promise.all([
    count(
      "sellers",
      // Same rule as /admin/sellers?status=pending, so the badge and the
      // list it links to always agree.
      sql`SELECT COUNT(*)::int AS n FROM sellers WHERE admin_approved_at IS NULL AND suspended_at IS NULL`,
    ),
    count("listings", sql`SELECT COUNT(*)::int AS n FROM products WHERE status = 'review'`),
    count(
      "gi",
      sql`SELECT COUNT(*)::int AS n FROM products WHERE gi_tag_region IS NOT NULL AND gi_tag_certified = false AND status <> 'archived'`,
    ),
    count(
      "refunds",
      sql`SELECT COUNT(*)::int AS n FROM refund_requests WHERE status IN ('pending', 'contested')`,
    ),
    count(
      "support",
      sql`SELECT COUNT(*)::int AS n FROM support_tickets WHERE status IN ('open', 'in_progress')`,
    ),
    count(
      "payouts",
      sql`SELECT COUNT(DISTINCT seller_id)::int AS n FROM escrow_holds WHERE status = 'released' AND payout_id IS NULL AND frozen_at IS NULL`,
    ),
    count(
      "taxonomy",
      sql`SELECT COUNT(*)::int AS n FROM category_proposals WHERE status = 'pending'`,
    ),
    count(
      "founding",
      sql`SELECT COUNT(*)::int AS n FROM founding_applications WHERE status = 'new'`,
    ),
    count(
      "ambassador-apps",
      sql`SELECT COUNT(*)::int AS n FROM ambassadors WHERE status = 'pending'`,
    ),
    count(
      "ambassador-payouts",
      sql`SELECT COUNT(*)::int AS n FROM (
            SELECT e.ambassador_id
              FROM ambassador_earnings e
              JOIN ambassadors a ON a.id = e.ambassador_id
             WHERE e.status = 'approved' AND e.payout_id IS NULL AND a.status = 'active'
             GROUP BY e.ambassador_id
            HAVING SUM(e.amount_inr_minor) >= COALESCE(
              (SELECT (value->>'minPayoutInrMinor')::bigint FROM platform_settings WHERE key = 'ambassadors'),
              100000)
          ) due`,
    ),
    count(
      "ad-requests",
      sql`SELECT COUNT(*)::int AS n FROM ad_campaigns WHERE status IN ('requested', 'approved')`,
    ),
  ]);

  return {
    sellersToVerify,
    listingsInReview,
    giClaims,
    refundsOpen,
    supportOpen,
    payoutsReady,
    taxonomyProposals,
    foundingNew,
    ambassadorApplications,
    ambassadorPayoutsDue,
    adRequests,
  };
}
