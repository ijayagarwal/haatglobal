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
export * from "./audit-logs";
export * from "./bank-accounts";
export * from "./carts";
export * from "./mailing-list";
export * from "./sellers";
export * from "./users";
