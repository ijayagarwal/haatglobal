import "server-only";

/**
 * Buyer-side notifications for RFQ lifecycle — Plan P5.C029.
 *
 * Today: the first-quote-arrival hook. The seller quote-submission
 * action (lands at P5.C031-035) calls notifyBuyerOfFirstQuote(rfqId)
 * immediately after the rfq_quotes upsert.
 *
 * Tomorrow (next stretches): closesAt-reached hook, awarded-quote
 * hook, etc. live alongside this.
 *
 * Idempotency: sendBuyerFirstQuoteEmail's sendEmail layer keys on
 * (template, rfqId) so even if multiple quotes arrive in the same
 * tick + this function fires twice, only one email goes out.
 */

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { categories, rfqs, users } from "@/lib/db/schema";
import { sendBuyerFirstQuoteEmail } from "@/lib/email/senders";
import { captureException } from "@/lib/observability/capture";

export async function notifyBuyerOfFirstQuote(rfqId: string): Promise<void> {
  try {
    const [row] = await db
      .select({
        rfqId: rfqs.id,
        categorySlug: rfqs.categorySlug,
        userEmail: users.email,
        userName: users.name,
      })
      .from(rfqs)
      .innerJoin(users, eq(users.id, rfqs.userId))
      .where(eq(rfqs.id, rfqId))
      .limit(1);
    if (!row?.userEmail) return;

    const [category] = await db
      .select({ nameEn: categories.nameEn })
      .from(categories)
      .where(eq(categories.slug, row.categorySlug))
      .limit(1);

    await sendBuyerFirstQuoteEmail({
      to: row.userEmail,
      buyerFirstName: firstNameOf(row.userName),
      rfqId,
      categoryLabel: category?.nameEn ?? row.categorySlug,
    });
  } catch (err) {
    captureException(err, { area: "rfq", action: "notify-buyer-first-quote", rfqId });
  }
}

function firstNameOf(full: string | null): string | null {
  if (!full) return null;
  const [first] = full.trim().split(/\s+/);
  return first ?? null;
}
