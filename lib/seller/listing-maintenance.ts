/**
 * AI Listing Creator maintenance switch.
 *
 * The LLM behind the Quick flow is being swapped for a new API. While that
 * lands, every AI entry point (method card, generate step, category
 * auto-suggest) checks this flag and steers sellers to the manual editor
 * instead of letting them hit a dead call.
 *
 * Flip to false when the new provider is wired and verified. Pure constant —
 * safe to import from server and client components alike.
 */
export const AI_LISTING_UNDER_MAINTENANCE = true;
