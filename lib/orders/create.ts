"use server";

/**
 * createOrder — transactional checkout finalisation (P3.C057).
 *
 * Run once per successful payment. Wraps in a single DB transaction so
 * either *every* row lands (orders + order_items + shipments +
 * escrow_holds + cart cleared) or *none* of them do. A half-written
 * order is the worst possible state — the buyer sees a missing
 * confirmation, the seller never sees the order, and the PSP holds
 * funds without a record.
 *
 * Caller is `app/(storefront)/checkout/CheckoutView.tsx` → `payCheckout`
 * → on success, this. We trust the payment intent ID + amount the
 * action returns; the order's totals are derived from the same
 * `loadCartView` snapshot the buyer just paid against (re-fetched
 * server-side here for honest stock + price at write time).
 *
 * Variant of the CartView shape we accept: we re-run `loadCartView`
 * inside the transaction so the buyer can't game prices by editing the
 * client cart between the summary render and the Pay click. This is
 * the same revalidation pattern the cart page uses on every render.
 *
 * Sellers: one shipment + one escrow hold per per-seller bundle. The
 * escrow row is `held` at MVP; the P4 release job flips it after
 * shipments.deliveredAt + 7d.
 */

import { eq } from "drizzle-orm";
import { z } from "zod";
import { getProfile } from "@/lib/auth/session";
import { loadCartView } from "@/lib/cart/server-view";
import { CHECKOUT_COUNTRIES } from "@/lib/checkout/schema";
import { db } from "@/lib/db/client";
import {
  cartItems,
  carts,
  escrowHolds,
  orderItems,
  orders,
  type ShipToSnapshot,
  shipments,
} from "@/lib/db/schema";
import { sendOrderConfirmationEmail } from "@/lib/email/senders";
import { SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { formatCurrency } from "@/lib/i18n/format";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { nextOrderNumber } from "./order-number";

const cartLineInput = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  qty: z.number().int().min(1).max(99),
});

const inputSchema = z.object({
  paymentIntentId: z.string().min(1),
  paymentProvider: z.enum(["mock", "razorpay", "stripe"]),
  buyerCountry: z.enum(CHECKOUT_COUNTRIES),
  buyerCurrency: z.enum(SUPPORTED_CURRENCIES),
  buyerEmail: z.string().email(),
  buyerPhone: z.string().optional(),
  shipTo: z.object({
    fullName: z.string().min(1),
    line1: z.string().min(1),
    line2: z.string().optional(),
    city: z.string().min(1),
    region: z.string().min(1),
    postalCode: z.string().min(1),
    country: z.string().length(2),
  }),
  lines: z.array(cartLineInput).min(1).max(50),
});

export type CreateOrderResult =
  | { ok: true; orderNumber: string; orderId: string }
  | {
      ok: false;
      reason:
        | "invalid_input"
        | "cart_empty"
        | "cart_unavailable"
        | "duplicate_payment"
        | "internal_error";
      message: string;
    };

export async function createOrder(input: unknown): Promise<CreateOrderResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid_input",
      message: parsed.error.issues[0]?.message ?? "Order details look off.",
    };
  }
  const data = parsed.data;

  try {
    // Idempotency: if a previous attempt already landed this intent ID, return
    // the same order rather than creating a duplicate. PSPs retry on network
    // hiccups; we should not.
    const [existing] = await db
      .select({ id: orders.id, orderNumber: orders.orderNumber })
      .from(orders)
      .where(eq(orders.paymentIntentId, data.paymentIntentId))
      .limit(1);
    if (existing) {
      return { ok: true, orderNumber: existing.orderNumber, orderId: existing.id };
    }

    // Re-fetch the cart view server-side so totals are computed against
    // current stock + FX, not whatever the client passed up.
    const view = await loadCartView({
      lines: data.lines,
      buyerCountry: data.buyerCountry,
      buyerCurrency: data.buyerCurrency,
    });
    if (view.bundles.length === 0) {
      return { ok: false, reason: "cart_empty", message: "There's nothing to order." };
    }
    if (view.bundles.some((b) => b.cost === null)) {
      return {
        ok: false,
        reason: "cart_unavailable",
        message: "One or more sellers in your cart can't ship to this destination right now.",
      };
    }

    const profile = await getProfile();
    const orderNumber = await nextOrderNumber();

    // ---- Transaction. Every insert in here or none of them. ----------
    let createdOrderId = "";
    await db.transaction(async (tx) => {
      const [orderRow] = await tx
        .insert(orders)
        .values({
          orderNumber,
          userId: profile?.id ?? null,
          buyerEmail: data.buyerEmail,
          buyerPhone: data.buyerPhone ?? null,
          shipTo: data.shipTo as ShipToSnapshot,
          subtotalMinor: view.subtotalMinor,
          shippingMinor: view.shippingMinor,
          dutyMinor: view.dutyMinor,
          taxMinor: view.taxMinor,
          totalMinor: view.totalMinor,
          currency: view.currency,
          status: "paid",
          paymentProvider: data.paymentProvider,
          paymentIntentId: data.paymentIntentId,
        })
        .returning({ id: orders.id });
      if (!orderRow) throw new Error("order insert returned no row");
      createdOrderId = orderRow.id;

      // order_items: flatten every bundle's lines.
      const itemRows = view.bundles.flatMap((bundle) =>
        bundle.lines.map((line) => ({
          orderId: orderRow.id,
          productId: line.productId,
          variantId: line.variantId ?? null,
          sellerId: bundle.sellerId,
          qty: line.qty,
          unitPriceInrMinor: line.unitPriceInrMinor,
          lineSubtotalMinor: line.subtotalMinor,
          lineDutyMinor: line.dutyMinor,
          titleSnapshot: line.titleEn,
          photoUrlSnapshot: line.primaryPhotoUrl ?? null,
          variantLabelSnapshot: line.variantLabel ?? null,
        })),
      );
      await tx.insert(orderItems).values(itemRows);

      // shipments: one per per-seller bundle.
      const shipmentRows = view.bundles
        .filter((b) => b.cost !== null)
        .map((bundle) => {
          const cost = bundle.cost as NonNullable<typeof bundle.cost>;
          const totalWeightG = bundle.lines.reduce((sum, l) => sum + (l.weightG ?? 0) * l.qty, 0);
          return {
            orderId: orderRow.id,
            sellerId: bundle.sellerId,
            status: "pending_pack" as const,
            carrier: "mock",
            etaBusinessDaysFrom: cost.etaBusinessDays[0],
            etaBusinessDaysTo: cost.etaBusinessDays[1],
            totalWeightG,
            shippingMinor: cost.shippingMinor,
            currency: view.currency,
            events: [
              {
                at: new Date().toISOString(),
                status: "pending_pack" as const,
                note: "Order placed — awaiting seller pack.",
              },
            ],
          };
        });
      await tx.insert(shipments).values(shipmentRows);

      // escrow_holds: one per per-seller bundle (held for now).
      const escrowRows = view.bundles
        .filter((b) => b.cost !== null)
        .map((bundle) => {
          const cost = bundle.cost as NonNullable<typeof bundle.cost>;
          return {
            orderId: orderRow.id,
            sellerId: bundle.sellerId,
            amountMinor: cost.totalMinor,
            currency: view.currency,
            status: "held" as const,
          };
        });
      await tx.insert(escrowHolds).values(escrowRows);

      // Cart cleared server-side for the signed-in buyer; anonymous buyer's
      // client store is cleared by CheckoutView after this resolves.
      if (profile) {
        const [cart] = await tx
          .select({ id: carts.id })
          .from(carts)
          .where(eq(carts.userId, profile.id))
          .limit(1);
        if (cart) {
          await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
        }
      }
    });

    // ---- Confirmation email — fire-and-forget. -----------------------
    // sendEmail itself never throws (see lib/email/send.ts), but we still
    // wrap so a missing Resend key in dev (or any unexpected throw out of
    // React Email's render) can never block a confirmed order.
    void (async () => {
      try {
        const lines = view.bundles.flatMap((b) =>
          b.lines.map((l) => ({
            titleSnapshot: l.titleEn,
            variantLabelSnapshot: l.variantLabel,
            qty: l.qty,
            unitFormatted: formatCurrency(Math.round(l.subtotalMinor / l.qty), view.currency, {
              fromMinor: true,
            }),
            lineFormatted: formatCurrency(l.subtotalMinor, view.currency, {
              fromMinor: true,
            }),
          })),
        );
        await sendOrderConfirmationEmail({
          to: data.buyerEmail,
          buyerFirstName: data.shipTo.fullName.split(/\s+/)[0] ?? null,
          orderNumber,
          lines,
          subtotalFormatted: formatCurrency(view.subtotalMinor, view.currency, {
            fromMinor: true,
          }),
          shippingFormatted: formatCurrency(view.shippingMinor, view.currency, {
            fromMinor: true,
          }),
          dutyFormatted:
            view.dutyMinor > 0
              ? formatCurrency(view.dutyMinor, view.currency, { fromMinor: true })
              : null,
          taxFormatted:
            view.taxMinor > 0
              ? formatCurrency(view.taxMinor, view.currency, { fromMinor: true })
              : null,
          totalFormatted: formatCurrency(view.totalMinor, view.currency, {
            fromMinor: true,
          }),
          shipToCity: data.shipTo.city,
          shipToCountry: data.shipTo.country,
          sellerCount: view.bundles.length,
        });
      } catch (err) {
        log.warn(
          { orderNumber, err: err instanceof Error ? err.message : String(err) },
          "order confirmation email send threw",
        );
      }
    })();

    return { ok: true, orderNumber, orderId: createdOrderId };
  } catch (err) {
    captureException(err, {
      tags: { area: "orders", action: "createOrder" },
      extra: { paymentIntentId: data.paymentIntentId },
    });
    return {
      ok: false,
      reason: "internal_error",
      message: "Couldn't finalise your order. Hold tight — your payment is recorded.",
    };
  }
}
