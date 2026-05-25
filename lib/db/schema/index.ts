/**
 * Drizzle schema barrel.
 *
 * Re-exports every table so `db` is fully typed and drizzle-kit discovers all
 * tables from one entry point. Tables are added here as they land:
 *   • users, sellers, bank_accounts, audit_logs   (P1.C031-C035)
 *   • products, variants, media, categories, ...   (P2)
 *   • orders, rfqs, reviews, escrow, ...            (P3-P5)
 */

// Phase 1 tables land in C031-C035; this barrel stays valid while empty.
export {};
