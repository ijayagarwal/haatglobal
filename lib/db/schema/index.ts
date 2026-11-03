/**
 * Drizzle schema barrel.
 *
 * Re-exports every table + enum + relations so `db` is fully typed and
 * drizzle-kit discovers all tables from one entry point. Tables added per
 * phase:
 *   • users, sellers, bank_accounts, audit_logs   (P1.C031-C035) ✓
 *   • products, variants, media, categories, ...   (P2)
 *   • orders, rfqs, reviews, escrow, ...            (P3-P5)
 */

export * from "./_shared";
export * from "./ad-campaigns";
export * from "./addresses";
export * from "./ambassadors";
export * from "./audit-logs";
export * from "./auth";
export * from "./b2b-profiles";
export * from "./back-in-stock-subscriptions";
export * from "./bank-accounts";
export * from "./buyer-business-profiles";
export * from "./carts";
export * from "./categories";
export * from "./category-requests";
export * from "./collection-products";
export * from "./collections";
export * from "./escrow-holds";
export * from "./founding-applications";
export * from "./invite-codes";
export * from "./mailing-list";
export * from "./notifications";
export * from "./offers";
export * from "./order-items";
export * from "./orders";
export * from "./payment-methods";
export * from "./payouts";
export * from "./platform-settings";
export * from "./product-media";
export * from "./product-quote-requests";
export * from "./product-variants";
export * from "./products";
export * from "./refund-requests";
export * from "./reviews";
export * from "./rfq-contract-payments";
export * from "./rfq-contract-signatures";
export * from "./rfq-contracts";
export * from "./rfq-production-milestones";
export * from "./rfq-quotes";
export * from "./rfqs";
export * from "./seller-stories";
export * from "./sellers";
export * from "./shipments";
export * from "./site-content";
export * from "./support-tickets";
export * from "./tax-ledger";
export * from "./taxonomy-proposals";
export * from "./users";
export * from "./view-history";
export * from "./wishlists";
