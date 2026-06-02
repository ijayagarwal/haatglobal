import "server-only";

/**
 * Price-drop fan-out — Plan P5.C067.
 *
 * Called from publishListing after the seller saves a new
 * basePriceInr. Compares old vs new; if the new price is strictly
 * lower, finds every wishlister of this product who has
 * `priceDropOptIn=true` + a deliverable email, then queues the
 * alert via sendPriceDropAlertEmail.
 *
 * Pure boundary (lib/wishlist/price-drop-pure.ts) holds the
 * "is this actually a drop" rule + price-formatting so the
 * orchestrator can stay a thin DB+email caller.
 */

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { products, sellers, users, wishlistItems, wishlists } from "@/lib/db/schema";
import { sendPriceDropAlertEmail } from "@/lib/email/senders";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { detectsPriceDrop, formatInrPaiseToInr } from "./price-drop-pure";

export async function firePriceDropAlerts(input: {
  productId: string;
  oldPriceInrPaise: number | null;
  newPriceInrPaise: number | null;
}): Promise<{ scanned: number; sent: number }> {
  if (!detectsPriceDrop(input.oldPriceInrPaise, input.newPriceInrPaise)) {
    return { scanned: 0, sent: 0 };
  }
  const oldPaise = input.oldPriceInrPaise as number;
  const newPaise = input.newPriceInrPaise as number;

  // Load product + seller in one shot for the email payload.
  const [row] = await db
    .select({
      productTitle: products.titleEn,
      productSlug: products.slug,
      sellerBusinessName: sellers.businessName,
      sellerUserName: users.name,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(eq(products.id, input.productId))
    .limit(1);
  if (!row || !row.productSlug) {
    return { scanned: 0, sent: 0 };
  }
  const sellerName = row.sellerBusinessName ?? row.sellerUserName ?? "the seller";

  // Recipients: distinct (user) where wishlist_items.productId = X
  // AND users.priceDropOptIn = true AND email is set.
  const recipients = await db
    .selectDistinct({
      email: users.email,
      name: users.name,
    })
    .from(wishlistItems)
    .innerJoin(wishlists, eq(wishlists.id, wishlistItems.wishlistId))
    .innerJoin(users, eq(users.id, wishlists.userId))
    .where(and(eq(wishlistItems.productId, input.productId), eq(users.priceDropOptIn, true)));

  if (recipients.length === 0) {
    return { scanned: 0, sent: 0 };
  }

  const oldFormatted = formatInrPaiseToInr(oldPaise);
  const newFormatted = formatInrPaiseToInr(newPaise);

  let sent = 0;
  await Promise.allSettled(
    recipients
      .filter((r) => r.email)
      .map(async (r) => {
        try {
          await sendPriceDropAlertEmail({
            to: r.email as string,
            buyerFirstName: firstNameOf(r.name),
            productId: input.productId,
            productSlug: row.productSlug as string,
            productTitle: row.productTitle,
            sellerName,
            oldPriceFormatted: oldFormatted,
            newPriceFormatted: newFormatted,
            newPriceInr: newPaise,
          });
          sent += 1;
        } catch (err) {
          captureException(err, {
            area: "wishlist",
            action: "notify-price-drop",
            productId: input.productId,
            to: r.email,
          });
        }
      }),
  );

  log.info(
    {
      productId: input.productId,
      scanned: recipients.length,
      sent,
      oldPaise,
      newPaise,
    },
    "price-drop alerts fan-out complete",
  );

  return { scanned: recipients.length, sent };
}

function firstNameOf(full: string | null): string | null {
  if (!full) return null;
  const [first] = full.trim().split(/\s+/);
  return first ?? null;
}
