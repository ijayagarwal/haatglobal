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

import { and, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import {
  buildOrderEarnings,
  notifyNewEarnings,
  resolveLinkAttribution,
} from "@/lib/ambassadors/lifecycle";
import { getProfile } from "@/lib/auth/session";
import { buildCartView, cartLineKey } from "@/lib/cart/build-view";
import { checkoutLinesSchema } from "@/lib/checkout/lines";
import { CHECKOUT_COUNTRIES } from "@/lib/checkout/schema";
import { mockPaymentsAllowed, verifyPaymentForOrder } from "@/lib/checkout/verify-payment";
import { db } from "@/lib/db/client";
import {
  ambassadorEarnings,
  cartItems,
  carts,
  discountRedemptions,
  escrowHolds,
  orderItems,
  orders,
  products,
  productVariants,
  type ShipToSnapshot,
  sellers,
  shipments,
  taxLedger,
} from "@/lib/db/schema";
import { SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { getEnabledPaymentMethods, getPaymentProvider } from "@/lib/integrations/payment";
import { isMethodAllowedForDestination } from "@/lib/integrations/payment/routing";
import { enqueueEmailSend } from "@/lib/jobs/enqueue";
import { log } from "@/lib/log";
import { track } from "@/lib/observability/analytics";
import { captureException } from "@/lib/observability/capture";
import { resolveDiscountForCart } from "@/lib/offers/queries";
import { rewardReferralForOrder } from "@/lib/offers/referral-actions";
import { sellerPriceFromListPrice } from "@/lib/pricing/markup";
import { getSettings } from "@/lib/settings";
import { tcsMinor } from "@/lib/tax/tcs";
import { orderTrackingPath } from "./access-key";
import { notifyNewOrderToSellers } from "./notify-sellers";
import { nextOrderNumber } from "./order-number";
import { loadSellerUnitPrices, sellerPriceKey } from "./seller-prices";
import { type BundleSettlement, discountShareOf, settleBundle } from "./settlement";
import { notifyLowStockAfterOrder } from "./stock";

const inputSchema = z.object({
  paymentIntentId: z.string().min(1),
  paymentProvider: z.enum(["mock", "razorpay", "stripe", "paypal"]),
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
    // 2-char ISO code, or the "OTHER" sentinel for out-of-list destinations.
    country: z.string().min(2).max(20),
    countryName: z.string().max(80).optional(),
  }),
  lines: checkoutLinesSchema,
  // The code only — never the amount. The server recomputes what it's worth.
  discountCode: z.string().trim().max(64).optional(),
});

export type CreateOrderResult =
  | {
      ok: true;
      orderNumber: string;
      orderId: string;
      /** /orders/N?k=… — opens for this buyer even as a guest. */
      trackingPath: string;
    }
  | {
      ok: false;
      reason:
        | "invalid_input"
        | "cart_empty"
        | "cart_unavailable"
        | "out_of_stock"
        | "duplicate_payment"
        /** The PSP couldn't be reached to confirm — safe to retry with the
         *  same intent id (createOrder is idempotent on it). */
        | "payment_unconfirmed"
        /** The PSP answered and the payment doesn't cover this order. */
        | "payment_rejected"
        | "internal_error";
      message: string;
    };

/**
 * Best-effort refund of a payment that arrived but didn't cover the order it
 * was presented for. Never throws — a failed refund is logged for ops, who
 * can finish it from the PSP dashboard with the intent id.
 */
async function refundUnmatchedPayment(
  rail: "mock" | "razorpay" | "stripe" | "paypal",
  intentId: string,
): Promise<void> {
  if (rail === "mock") return;
  try {
    const provider = getPaymentProvider(rail);
    const result = await provider.refundIntent?.({ intentId, reason: "other" });
    if (!result?.ok) {
      log.error(
        { intentId, rail, result },
        "createOrder: automatic refund of an unmatched payment failed — refund manually",
      );
    }
  } catch (err) {
    captureException(err, {
      tags: { area: "orders", action: "refund-unmatched" },
      extra: { intentId },
    });
  }
}

/** Thrown inside the order transaction when a guarded stock decrement
 *  matches zero rows — rolls back every insert before the buyer gets a
 *  confirmed order for a unit that no longer exists. */
class OutOfStockError extends Error {
  constructor(readonly productTitle: string) {
    super(`out of stock: ${productTitle}`);
    this.name = "OutOfStockError";
  }
}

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

  // Destination routing, enforced server-side. The checkout picker already
  // hides the wrong gateways, but that's presentation — this is the rule.
  // India settles through Razorpay on domestic rails; a request that pairs
  // an Indian destination with a foreign gateway is rejected here. The mock
  // rail is only a rail on a mock deployment (verifyPaymentForOrder enforces
  // the same thing; checking here too fails fast with a clear message).
  if (
    (data.paymentProvider === "mock" && !mockPaymentsAllowed()) ||
    !isMethodAllowedForDestination(
      data.buyerCountry,
      data.paymentProvider,
      getEnabledPaymentMethods(),
    )
  ) {
    return {
      ok: false,
      reason: "invalid_input",
      message: "That payment method isn't available for this destination.",
    };
  }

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
      return {
        ok: true,
        orderNumber: existing.orderNumber,
        orderId: existing.id,
        trackingPath: orderTrackingPath(existing.orderNumber),
      };
    }

    // Re-fetch the cart view server-side so totals are computed against
    // current stock + FX, not whatever the client passed up. The private
    // half (list price + any reseller margin per line) never leaves the
    // server; settlement reads it below.
    const { view, privateLines } = await buildCartView({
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

    // Re-resolve the discount server-side against the freshly loaded cart.
    // The client tells us WHICH code, never how much it's worth — the amount
    // is recomputed here from the same subtotal we're about to charge, so a
    // tampered client can't manufacture a bigger discount. An invalid code
    // silently drops to no discount rather than failing a paid checkout: the
    // money has already moved by this point.
    const discount = data.discountCode
      ? await resolveDiscountForCart({
          code: data.discountCode,
          subtotalMinor: view.subtotalMinor,
          currency: view.currency,
          userId: profile?.id ?? null,
        }).then((r) => (r.ok ? r.discount : null))
      : null;

    // ---- Proof of payment. ----------------------------------------------
    // Ask the PSP what it actually captured against this intent, and check
    // it covers the total computed above. Until this existed, any request
    // naming an intent id — invented, reused from a cheaper cart, or "mock"
    // on a live deployment — booked a PAID order that sellers would ship.
    const expectedTotalMinor = Math.max(0, view.totalMinor - (discount?.amountMinor ?? 0));
    const payment = await verifyPaymentForOrder({
      rail: data.paymentProvider,
      intentId: data.paymentIntentId,
      expectedMinor: expectedTotalMinor,
      currency: view.currency,
    });
    if (!payment.ok) {
      const retryable = payment.reason === "lookup_failed";
      log.error(
        {
          intentId: data.paymentIntentId,
          rail: data.paymentProvider,
          reason: payment.reason,
          detail: payment.message,
          expectedTotalMinor,
          currency: view.currency,
        },
        "createOrder: payment did not verify — order not booked",
      );
      captureException(new Error(`payment verification failed: ${payment.reason}`), {
        tags: { area: "orders", action: "verify-payment", reason: payment.reason },
        extra: { intentId: data.paymentIntentId, rail: data.paymentProvider, expectedTotalMinor },
      });
      // Money that arrived but doesn't cover this cart goes back. The buyer
      // (or an attacker) gets their partial payment refunded rather than
      // either an order they didn't pay for or a silent loss.
      if (payment.reason === "underpaid" || payment.reason === "currency_mismatch") {
        void refundUnmatchedPayment(data.paymentProvider, data.paymentIntentId);
      }
      return {
        ok: false,
        reason: retryable ? "payment_unconfirmed" : "payment_rejected",
        message: retryable
          ? "We couldn't confirm your payment with the provider just now. Please don't pay again — we'll retry in a moment."
          : `Your payment didn't match this order, so we haven't booked it. If you were charged, it's being refunded — contact support with reference ${data.paymentIntentId}.`,
      };
    }
    if (payment.overpaidMinor > 0) {
      log.warn(
        { intentId: data.paymentIntentId, overpaidMinor: payment.overpaidMinor },
        "createOrder: buyer paid more than the recomputed total — review for a partial refund",
      );
    }

    // ---- Settlement snapshot (INR). ---------------------------------------
    // Fix, per seller bundle, what the seller is owed — their own price per
    // unit plus logistics pass-through — at the moment of sale. Payouts read
    // these numbers; a later price edit, margin change or FX move can't alter
    // a sale that already happened (lib/orders/settlement.ts).
    const [pricingSettings, payoutSettings, sellerUnitPrices] = await Promise.all([
      getSettings("pricing"),
      getSettings("payouts"),
      loadSellerUnitPrices(view.bundles.flatMap((b) => b.lines)),
    ]);
    // haat's list price per unit (excluding any reseller margin) and the
    // reseller margin, from the server-only half of the cart view.
    const privateFor = (line: {
      productId: string;
      variantId?: string;
      unitPriceInrMinor: number;
    }) =>
      privateLines.get(cartLineKey(line)) ?? {
        listUnitInrMinor: line.unitPriceInrMinor,
        resaleMarginUnitInrMinor: 0,
        resale: null,
      };
    const sellerUnitFor = (line: {
      productId: string;
      variantId?: string;
      unitPriceInrMinor: number;
    }) =>
      sellerUnitPrices.get(sellerPriceKey(line.productId, line.variantId)) ??
      // Product vanished mid-checkout — never pay more than the list price
      // could have carried.
      sellerPriceFromListPrice(privateFor(line).listUnitInrMinor, pricingSettings.markupBps);
    const settlementBySeller = new Map<string, BundleSettlement>();
    for (const bundle of view.bundles) {
      if (!bundle.cost) continue;
      settlementBySeller.set(
        bundle.sellerId,
        settleBundle({
          lines: bundle.lines.map((l) => ({
            qty: l.qty,
            listUnitInrMinor: privateFor(l).listUnitInrMinor,
            sellerUnitInrMinor: sellerUnitFor(l),
            resaleMarginUnitInrMinor: privateFor(l).resaleMarginUnitInrMinor,
          })),
          shippingInrMinor: bundle.cost.inr.shippingMinor,
          dutyInrMinor: bundle.cost.inr.dutyMinor,
          taxInrMinor: bundle.cost.inr.taxMinor,
          passThroughLogistics: payoutSettings.passThroughLogistics,
        }),
      );
    }

    // ---- Ambassador attribution. -----------------------------------------
    // A resale line belongs to its reseller; everything else to whoever's
    // link the buyer last clicked (cookie), if anyone. Self-referrals and
    // expired / inactive codes attribute to nobody.
    const buyerIdentity = { buyerUserId: profile?.id ?? null, buyerEmail: data.buyerEmail };
    const linkAmbassador = await resolveLinkAttribution(buyerIdentity);
    const firstResale = view.bundles
      .flatMap((b) => b.lines)
      .map((l) => privateFor(l).resale)
      .find((r) => r !== null);
    const orderAmbassadorId = firstResale?.ambassadorId ?? linkAmbassador?.id ?? null;

    // Allocated only once payment is proven, so a rejected attempt doesn't
    // burn a number from the sequence.
    const orderNumber = await nextOrderNumber();
    let createdEarnings: Awaited<ReturnType<typeof buildOrderEarnings>> = [];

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
          discountMinor: discount?.amountMinor ?? 0,
          discountCode: discount?.code ?? null,
          shippingMinor: view.shippingMinor,
          dutyMinor: view.dutyMinor,
          taxMinor: view.taxMinor,
          totalMinor: expectedTotalMinor,
          currency: view.currency,
          status: "paid",
          paymentProvider: data.paymentProvider,
          paymentIntentId: data.paymentIntentId,
          markupBps: pricingSettings.markupBps,
          ambassadorId: orderAmbassadorId,
          attributionSource: firstResale ? "resale" : linkAmbassador ? "link" : null,
        })
        .returning({ id: orders.id });
      if (!orderRow) throw new Error("order insert returned no row");
      createdOrderId = orderRow.id;

      // order_items: flatten every bundle's lines.
      const itemRows = view.bundles.flatMap((bundle) =>
        bundle.lines.map((line) => {
          const priv = privateFor(line);
          return {
            orderId: orderRow.id,
            productId: line.productId,
            variantId: line.variantId ?? null,
            sellerId: bundle.sellerId,
            qty: line.qty,
            unitPriceInrMinor: line.unitPriceInrMinor,
            sellerUnitPriceInrMinor: sellerUnitFor(line),
            resaleLinkId: priv.resale?.linkId ?? null,
            resaleMarginInrMinor: priv.resale ? priv.resaleMarginUnitInrMinor : null,
            lineSubtotalMinor: line.subtotalMinor,
            lineDutyMinor: line.dutyMinor,
            titleSnapshot: line.titleEn,
            photoUrlSnapshot: line.primaryPhotoUrl ?? null,
            variantLabelSnapshot: line.variantLabel ?? null,
          };
        }),
      );
      const insertedItems = await tx.insert(orderItems).values(itemRows).returning({
        id: orderItems.id,
        productId: orderItems.productId,
        variantId: orderItems.variantId,
      });

      // ---- Ambassador earnings (pending until escrow releases). ---------
      // Inside the transaction: an order and what it earned commit together.
      const itemIdByKey = new Map(
        insertedItems.map((i) => [
          cartLineKey({ productId: i.productId ?? "", variantId: i.variantId ?? undefined }),
          i.id,
        ]),
      );
      createdEarnings = await buildOrderEarnings({
        orderId: orderRow.id,
        buyer: buyerIdentity,
        linkAmbassador,
        discountShare: discountShareOf(discount?.amountMinor ?? 0, view.subtotalMinor),
        lines: view.bundles.flatMap((bundle) =>
          bundle.lines.flatMap((line) => {
            const orderItemId = itemIdByKey.get(cartLineKey(line));
            if (!orderItemId) return [];
            const priv = privateFor(line);
            return [
              {
                orderItemId,
                sellerId: bundle.sellerId,
                qty: line.qty,
                sellerUnitInrMinor: sellerUnitFor(line),
                resale: priv.resale
                  ? {
                      linkId: priv.resale.linkId,
                      ambassadorId: priv.resale.ambassadorId,
                      ambassadorUserId: priv.resale.ambassadorUserId,
                      marginUnitInrMinor: priv.resaleMarginUnitInrMinor,
                    }
                  : null,
              },
            ];
          }),
        ),
      });
      if (createdEarnings.length > 0) {
        await tx.insert(ambassadorEarnings).values(createdEarnings).onConflictDoNothing();
      }

      // ---- Stock decrement, guarded. -----------------------------------
      // The WHERE clause re-checks the quantity at write time, so two
      // buyers racing for the last unit can't both win: the second
      // UPDATE matches zero rows, we throw, and the whole transaction
      // (order + items + shipments + escrow) rolls back before the
      // buyer is charged a confirmed order.
      for (const item of itemRows) {
        if (item.variantId) {
          const updated = await tx
            .update(productVariants)
            .set({ stock: sql`${productVariants.stock} - ${item.qty}` })
            .where(
              and(eq(productVariants.id, item.variantId), gte(productVariants.stock, item.qty)),
            )
            .returning({ id: productVariants.id });
          if (updated.length === 0) {
            throw new OutOfStockError(item.titleSnapshot);
          }
        } else {
          // No-variant line: made-to-order and legacy NULL-stock listings
          // are uncapped — skip. Finite-stock listings get the same
          // guarded decrement as variants: zero rows updated means the
          // last unit went to someone else mid-checkout.
          const [p] = await tx
            .select({ stockQty: products.stockQty, madeToOrder: products.madeToOrder })
            .from(products)
            .where(eq(products.id, item.productId))
            .limit(1);
          if (p && !p.madeToOrder && p.stockQty !== null) {
            const updated = await tx
              .update(products)
              .set({ stockQty: sql`${products.stockQty} - ${item.qty}` })
              .where(
                and(
                  eq(products.id, item.productId),
                  isNotNull(products.stockQty),
                  gte(products.stockQty, item.qty),
                ),
              )
              .returning({ id: products.id });
            if (updated.length === 0) {
              throw new OutOfStockError(item.titleSnapshot);
            }
          }
        }
      }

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

      // escrow_holds: one per per-seller bundle (held until delivery + the
      // seller's payout window). Carries the INR settlement snapshot the
      // payout run pays from. `amountMinor` is what the buyer actually paid
      // for the bundle: its total less its share of any discount (by goods
      // subtotal; the last bundle takes the rounding remainder), so a full
      // refund of one bundle can never exceed what was captured for it.
      const costedBundles = view.bundles.filter((b) => b.cost !== null);
      const discountTotal = discount?.amountMinor ?? 0;
      let discountLeft = discountTotal;
      const escrowRows = costedBundles.map((bundle, index) => {
        const cost = bundle.cost as NonNullable<typeof bundle.cost>;
        const s = settlementBySeller.get(bundle.sellerId);
        const share =
          index === costedBundles.length - 1
            ? discountLeft
            : view.subtotalMinor > 0
              ? Math.floor((discountTotal * cost.subtotalMinor) / view.subtotalMinor)
              : 0;
        discountLeft -= share;
        return {
          orderId: orderRow.id,
          sellerId: bundle.sellerId,
          amountMinor: Math.max(0, cost.totalMinor - share),
          currency: view.currency,
          status: "held" as const,
          pricingModel: s ? "seller_price" : null,
          goodsSellerInrMinor: s?.goodsSellerInrMinor ?? null,
          goodsListInrMinor: s?.goodsListInrMinor ?? null,
          shippingInrMinor: s?.shippingInrMinor ?? null,
          dutyInrMinor: s?.dutyInrMinor ?? null,
          taxInrMinor: s?.taxInrMinor ?? null,
          sellerPayoutInrMinor: s?.sellerPayoutInrMinor ?? null,
        };
      });
      await tx.insert(escrowHolds).values(escrowRows);

      // tax_ledger: per-bundle TCS accrual (P4.C076). Taxable value = the
      // SELLER'S supply value — Σ seller price × qty — which is what this
      // always meant (before the margin existed, the list price WAS the
      // seller's price). haat's margin is haat's own income, not part of the
      // seller's supply. We snapshot the seller's current GSTIN so a later
      // update to the sellers row doesn't retroactively change the filing.
      const sellerIdsInOrder = Array.from(
        new Set(view.bundles.filter((b) => b.cost !== null).map((b) => b.sellerId)),
      );
      const sellerGstins = sellerIdsInOrder.length
        ? await tx
            .select({ id: sellers.id, gstNumber: sellers.gstNumber })
            .from(sellers)
            .where(inArray(sellers.id, sellerIdsInOrder))
        : [];
      const gstinBySeller = new Map<string, string | null>(
        sellerGstins.map((s) => [s.id, s.gstNumber]),
      );
      const taxRows = view.bundles
        .filter((b) => b.cost !== null)
        .map((bundle) => {
          const taxableInrMinor =
            settlementBySeller.get(bundle.sellerId)?.goodsSellerInrMinor ??
            bundle.lines.reduce((sum, l) => sum + sellerUnitFor(l) * l.qty, 0);
          return {
            orderId: orderRow.id,
            sellerId: bundle.sellerId,
            taxableInrMinor,
            tcsInrMinor: tcsMinor(taxableInrMinor),
            sellerGstinSnapshot: gstinBySeller.get(bundle.sellerId) ?? null,
          };
        });
      if (taxRows.length > 0) {
        await tx.insert(taxLedger).values(taxRows);
      }

      // Redemption lands inside the transaction, so the code's remaining
      // uses and the order that spent them commit together — two concurrent
      // checkouts can't both claim the last use of a one-shot code. The
      // unique index on orderId also makes a retried checkout idempotent.
      if (discount) {
        await tx.insert(discountRedemptions).values({
          discountCodeId: discount.id,
          userId: profile?.id ?? null,
          orderId: orderRow.id,
          amountMinor: discount.amountMinor,
          currency: view.currency,
        });
      }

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

    // ---- Confirmation email — via the jobs seam. ---------------------
    // enqueueEmailSend dispatches to BullMQ when JOBS_ENABLED=true; in
    // dev/CI (jobs disabled) it runs inline as a fire-and-forget IIFE
    // built on the same processEmailSendInline handler the worker uses.
    // Either way the call returns immediately + a Resend hiccup can
    // never block a confirmed order. The inline handler reads the
    // order back from the DB inside the IIFE, so we don't have to
    // build email props here anymore.
    void enqueueEmailSend({ kind: "order_confirmation", orderNumber });

    // Settle any referral this buyer arrived through. Fire-and-forget after
    // commit: the reward is a nice-to-have and must never risk a confirmed
    // order. Idempotent, so a retried checkout can't mint two rewards.
    if (profile) {
      void rewardReferralForOrder({ refereeUserId: profile.id, orderId: createdOrderId });
    }

    // Tell each ambassador what this order earned them. After commit, best
    // effort — the ledger row is the record; the bell is a courtesy.
    if (createdEarnings.length > 0) {
      void notifyNewEarnings(createdEarnings, orderNumber);
    }

    // New-order seller alerts — bell + instant email, one per seller in
    // the cart. Fire-and-forget after commit.
    void notifyNewOrderToSellers(
      orderNumber,
      view.bundles.map((b) => ({
        sellerId: b.sellerId,
        itemCount: b.lines.reduce((n, l) => n + l.qty, 0),
      })),
    ).catch((err) =>
      captureException(err, { tags: { area: "orders", action: "new_order_notify" } }),
    );

    // Low / sold-out stock seller alerts — fire-and-forget after commit so a
    // notification write can never block (or roll back) a confirmed order.
    void notifyLowStockAfterOrder(
      view.bundles.flatMap((b) =>
        b.lines.map((l) => ({
          productId: l.productId,
          variantId: l.variantId ?? null,
          qty: l.qty,
          titleSnapshot: l.titleEn,
        })),
      ),
    ).catch((err) =>
      captureException(err, { tags: { area: "orders", action: "low_stock_notify" } }),
    );

    track({
      event: "order_placed",
      distinctId: profile?.id ?? null,
      properties: {
        orderNumber,
        currency: view.currency,
        totalMinor: view.totalMinor,
        bundleCount: view.bundles.length,
        guestCheckout: !profile,
      },
    });

    return {
      ok: true,
      orderNumber,
      orderId: createdOrderId,
      trackingPath: orderTrackingPath(orderNumber),
    };
  } catch (err) {
    // Every failure below happens AFTER the payment was verified as
    // captured, so the buyer has paid. Leaving that money with us and no
    // order is the one outcome we can't accept: refund it, unless the order
    // did land (an error after commit).
    if (err instanceof OutOfStockError) {
      void refundUnmatchedPayment(data.paymentProvider, data.paymentIntentId);
      return {
        ok: false,
        reason: "out_of_stock",
        message: `"${err.productTitle}" sold out while you were paying, so we couldn't book your order. Your payment is being refunded in full — banks usually show it within 5–10 business days. Remove the piece from your cart to check out the rest.`,
      };
    }
    captureException(err, {
      tags: { area: "orders", action: "createOrder" },
      extra: { paymentIntentId: data.paymentIntentId },
    });
    const landed = await db
      .select({ id: orders.id, orderNumber: orders.orderNumber })
      .from(orders)
      .where(eq(orders.paymentIntentId, data.paymentIntentId))
      .limit(1)
      .then((rows) => ({ known: true as const, row: rows[0] }))
      .catch(() => ({ known: false as const, row: undefined }));
    if (landed.row) {
      return {
        ok: true,
        orderNumber: landed.row.orderNumber,
        orderId: landed.row.id,
        trackingPath: orderTrackingPath(landed.row.orderNumber),
      };
    }
    if (landed.known) {
      void refundUnmatchedPayment(data.paymentProvider, data.paymentIntentId);
      return {
        ok: false,
        reason: "internal_error",
        message: `Something went wrong booking your order, so we've refunded your payment in full (reference ${data.paymentIntentId}). Please try again in a moment.`,
      };
    }
    // Can't even tell whether the order exists — leave the money for a
    // person to reconcile rather than refunding a real order.
    log.error(
      { intentId: data.paymentIntentId, rail: data.paymentProvider },
      "createOrder: failed after payment and the order lookup failed — reconcile manually",
    );
    return {
      ok: false,
      reason: "internal_error",
      message: `Couldn't finalise your order. Please don't pay again — your payment is recorded under reference ${data.paymentIntentId} and our team will sort it out.`,
    };
  }
}
