"use server";

/**
 * Per-product bulk RFQ — the simple replacement for the old matching-engine
 * B2B. A signed-in buyer asks one seller for a bulk price on one listing;
 * the seller replies (or declines) through the dashboard. No contact details
 * are exchanged — haat routes everything in-app + by email.
 *
 *   createQuoteRequest    (buyer)  → opens a request, notifies the seller.
 *   respondToQuoteRequest (seller) → records price/lead-time/note, notifies buyer.
 *   declineQuoteRequest   (seller) → marks declined, notifies buyer.
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getProfile, requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { productQuoteRequests, products, sellers, users } from "@/lib/db/schema";
import { sendBuyerQuoteResponseEmail, sendSellerQuoteRequestEmail } from "@/lib/email/senders";
import { createNotification } from "@/lib/notifications/create";
import { captureException } from "@/lib/observability/capture";

export type CreateQuoteRequestResult =
  | { ok: true }
  | { ok: false; reason: "unauthenticated" | "invalid" | "unavailable" | "below_min" };

const createSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.coerce.number().int().min(1).max(10_000_000),
  note: z.string().trim().max(1000).optional(),
});

export async function createQuoteRequest(input: unknown): Promise<CreateQuoteRequestResult> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };

  const profile = await getProfile();
  if (!profile) return { ok: false, reason: "unauthenticated" };

  const [row] = await db
    .select({
      productId: products.id,
      titleEn: products.titleEn,
      status: products.status,
      rfqEnabled: products.rfqEnabled,
      rfqMinQty: products.rfqMinQty,
      sellerId: sellers.id,
      sellerUserId: sellers.userId,
      sellerEmail: users.email,
      sellerName: users.name,
      sellerBusinessName: sellers.businessName,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(eq(products.id, parsed.data.productId))
    .limit(1);

  if (!row || row.status !== "published" || !row.rfqEnabled) {
    return { ok: false, reason: "unavailable" };
  }
  if (row.rfqMinQty && parsed.data.quantity < row.rfqMinQty) {
    return { ok: false, reason: "below_min" };
  }

  const [created] = await db
    .insert(productQuoteRequests)
    .values({
      productId: row.productId,
      sellerId: row.sellerId,
      buyerUserId: profile.id,
      quantity: parsed.data.quantity,
      note: parsed.data.note ?? null,
    })
    .returning({ id: productQuoteRequests.id });

  // Notify the seller — bell + email. Fire-and-forget: a notification hiccup
  // must never fail the buyer's request.
  if (row.sellerUserId) {
    await createNotification({
      userId: row.sellerUserId,
      kind: "quote_request",
      title: "New bulk quote request",
      body: `${parsed.data.quantity.toLocaleString("en-US")} × ${row.titleEn} — reply with your price.`,
      href: "/seller/rfqs",
      payload: { requestId: created.id },
    });
  }
  if (row.sellerEmail) {
    try {
      await sendSellerQuoteRequestEmail({
        to: row.sellerEmail,
        sellerFirstName: row.sellerName?.split(" ")[0] ?? row.sellerBusinessName ?? null,
        productTitle: row.titleEn,
        quantity: parsed.data.quantity,
        requestId: created.id,
      });
    } catch (err) {
      captureException(err, { tags: { area: "email", template: "seller-quote-request" } });
    }
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Seller responses
// ---------------------------------------------------------------------------

async function loadSellerForUser(userId: string) {
  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, userId))
    .limit(1);
  return seller ?? null;
}

/** Load an OPEN request owned by this seller + the buyer's contactable row. */
async function loadOwnedOpenRequest(requestId: string, sellerId: string) {
  const [row] = await db
    .select({
      id: productQuoteRequests.id,
      status: productQuoteRequests.status,
      buyerUserId: productQuoteRequests.buyerUserId,
      buyerEmail: users.email,
      buyerName: users.name,
      productTitle: products.titleEn,
    })
    .from(productQuoteRequests)
    .innerJoin(products, eq(products.id, productQuoteRequests.productId))
    .leftJoin(users, eq(users.id, productQuoteRequests.buyerUserId))
    .where(and(eq(productQuoteRequests.id, requestId), eq(productQuoteRequests.sellerId, sellerId)))
    .limit(1);
  return row ?? null;
}

async function notifyBuyerOfResponse(
  req: {
    id: string;
    buyerUserId: string;
    buyerEmail: string | null;
    buyerName: string | null;
    productTitle: string;
  },
  declined: boolean,
  responseNote: string | null,
): Promise<void> {
  await createNotification({
    userId: req.buyerUserId,
    kind: "quote_response",
    title: declined ? "A seller replied to your quote request" : "Your bulk quote is in",
    body: declined
      ? `The seller can't take a bulk order for ${req.productTitle} right now.`
      : `The seller sent a quote for ${req.productTitle}.`,
    href: "/account/quote-requests",
    payload: { requestId: req.id },
  });
  if (req.buyerEmail) {
    try {
      await sendBuyerQuoteResponseEmail({
        to: req.buyerEmail,
        buyerFirstName: req.buyerName?.split(" ")[0] ?? null,
        productTitle: req.productTitle,
        declined,
        responseNote,
        requestId: req.id,
      });
    } catch (err) {
      captureException(err, { tags: { area: "email", template: "buyer-quote-response" } });
    }
  }
}

const respondSchema = z.object({
  requestId: z.string().uuid(),
  unitPriceInr: z.coerce.number().int().min(0).max(100_000_000).optional(),
  leadTimeDays: z.coerce.number().int().min(0).max(3650).optional(),
  note: z.string().trim().max(2000).optional(),
});

export async function respondToQuoteRequest(formData: FormData): Promise<void> {
  const profile = await requireSeller("/seller/rfqs");
  const seller = await loadSellerForUser(profile.id);
  if (!seller) redirect("/seller/rfqs");

  const num = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" && v.trim() !== "" ? v : undefined;
  };
  const parsed = respondSchema.safeParse({
    requestId: formData.get("requestId"),
    unitPriceInr: num("unitPriceInr"),
    leadTimeDays: num("leadTimeDays"),
    note: formData.get("note") ?? undefined,
  });
  if (!parsed.success) redirect("/seller/rfqs");

  const req = await loadOwnedOpenRequest(parsed.data.requestId, seller.id);
  if (!req || req.status !== "open") redirect("/seller/rfqs");

  await db
    .update(productQuoteRequests)
    .set({
      status: "responded",
      sellerResponseNote: parsed.data.note ?? null,
      // Buyer-facing quotes are stored in paise like every other money column.
      sellerQuotedUnitPriceInr:
        parsed.data.unitPriceInr != null ? parsed.data.unitPriceInr * 100 : null,
      sellerLeadTimeDays: parsed.data.leadTimeDays ?? null,
      respondedAt: new Date(),
    })
    .where(eq(productQuoteRequests.id, req.id));

  await notifyBuyerOfResponse(req, false, parsed.data.note ?? null);

  revalidatePath("/seller/rfqs");
  redirect("/seller/rfqs");
}

export async function declineQuoteRequest(formData: FormData): Promise<void> {
  const profile = await requireSeller("/seller/rfqs");
  const seller = await loadSellerForUser(profile.id);
  if (!seller) redirect("/seller/rfqs");

  const requestId = String(formData.get("requestId") ?? "");
  const note = String(formData.get("note") ?? "").trim() || null;
  if (!requestId) redirect("/seller/rfqs");

  const req = await loadOwnedOpenRequest(requestId, seller.id);
  if (req && req.status === "open") {
    await db
      .update(productQuoteRequests)
      .set({ status: "declined", sellerResponseNote: note, respondedAt: new Date() })
      .where(eq(productQuoteRequests.id, req.id));
    await notifyBuyerOfResponse(req, true, note);
  }

  revalidatePath("/seller/rfqs");
  redirect("/seller/rfqs");
}
