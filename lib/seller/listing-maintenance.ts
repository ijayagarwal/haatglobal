/**
 * AI Listing Creator maintenance switch.
 *
 * The LLM behind the Quick flow now runs through the provider abstraction
 * (lib/ai) with OpenAI + Anthropic backends interchangeable via AI_PROVIDER
 * / auto-detect. With that wired and verified, the Quick flow is live again:
 * every AI entry point (method card, generate step, category auto-suggest,
 * custom-category normalisation) makes a real call.
 *
 * Flip back to true to steer sellers to the manual editor if the AI backend
 * needs to go down for maintenance. Pure constant — safe to import from
 * server and client components alike.
 */
export const AI_LISTING_UNDER_MAINTENANCE = false;
