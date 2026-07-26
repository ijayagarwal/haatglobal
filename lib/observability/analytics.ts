import "server-only";

/**
 * Analytics event tracker — Plan P4.C088, Build Spec §18.
 *
 * Closed event taxonomy: every event the funnel cares about is
 * named here as a typed literal. New events MUST be added to the
 * union — keeps the analytics dashboard reading the same set of
 * names regardless of where the call originated.
 *
 * Today: structured-log each event. Tomorrow (MIXPANEL_PROJECT_TOKEN
 * present): delegate to the mixpanel Node SDK. Call sites don't
 * change.
 *
 * `distinctId` is the user id when signed in; falls back to the
 * session-cookie id for guest checkout. The caller passes it
 * explicitly so this module stays a pure dispatcher.
 */

import { log } from "@/lib/log";

/**
 * Closed taxonomy — Build Spec §18 + the funnel slides we need at
 * launch. Add new names here (and only here) when wiring a new
 * track call.
 */
export type AnalyticsEvent =
  // Account funnel
  | "signup_started"
  | "signup_completed"
  | "seller_signup_completed"
  // Product discovery
  | "product_viewed"
  | "product_search"
  // Cart / checkout
  | "add_to_cart"
  | "checkout_started"
  | "order_placed"
  // Refunds / disputes
  | "refund_requested"
  | "refund_resolved"
  // Reviews
  | "review_submitted"
  | "review_helpful_toggled"
  // Seller surfaces
  | "listing_published"
  | "listings_bulk_created"
  | "shipment_packed"
  // B2B (future)
  | "rfq_submitted"
  | "rfq_quote_submitted"
  | "quote_accepted"
  | "sample_requested"
  | "sample_nudge_sent"
  // Support
  | "support_ticket_created"
  | "support_ticket_follow_up"
  // Compliance (P6.C053)
  | "user_self_delete_requested";

export type AnalyticsProperties = Record<string, string | number | boolean | null | undefined>;

/**
 * Fire an analytics event. Best-effort: failures never throw so
 * downstream business logic stays clean.
 */
export function track(input: {
  event: AnalyticsEvent;
  distinctId: string | null | undefined;
  properties?: AnalyticsProperties;
}): void {
  try {
    log.info(
      {
        event: input.event,
        distinctId: input.distinctId ?? null,
        ...(input.properties ?? {}),
      },
      "analytics",
    );
  } catch {
    // never throw from the analytics seam
  }
}
