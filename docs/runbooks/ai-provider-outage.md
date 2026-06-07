# AI provider outage

The AI Listing Creator and the homepage AI re-rank both call
Anthropic via `lib/ai/provider.ts`. This runbook covers what to
do when Anthropic returns 5xx or stops responding.

## Detection

- Sentry alerts on `lib/ai/*` errors at 5/min sustained.
- Langfuse trace dashboard shows error rate at `claude.*`.
- User-visible symptom: AI Listing Creator stalls past 60s,
  search re-rank silently falls back to the raw pgvector order.

## Containment

### Step 1 — confirm Anthropic side

Check Anthropic status: <https://status.anthropic.com>. If
they're degraded, our circuit-breaker kicks in (60s timeout in
`lib/ai/claude.ts`) and surfaces a brand-voice "AI is taking a
breath" message.

### Step 2 — fall back to manual listings

If the outage is sustained:

1. In Vercel env, set `AI_LISTING_FORCE_MANUAL=true`.
2. Redeploy. The Quick listing creator's `/seller/listings/new`
   choice screen now routes to the Detailed (manual) form by
   default. Sellers can still hand-write listings.
3. Post in the seller dashboard banner: "AI listings paused —
   typing manually works the same; the AI is back online
   shortly."

### Step 3 — fall back for search ranking

`/search` falls back to pgvector cosine order without a Claude
re-rank automatically when `lib/ai/provider.ts` returns null.
No manual switch needed. Confirm via the `?debug=ai` query
parameter on `/search` (BACKLOG — gated to admins).

### Step 4 — credit affected sellers (if Sev 2+)

If a seller couldn't publish their first listing during the
outage, the tier-evaluator should not penalise the gap. Manually
clear `tier_demotion_warned_at` for the affected sellers via
the admin panel.

## Recovery

1. Watch the status page. Once Anthropic returns to green,
   wait 10 minutes and unflip `AI_LISTING_FORCE_MANUAL`.
2. Verify the smoke listing job runs cleanly:

   ```sh
   npm run ai:smoke:listing
   ```

3. Spot-check three recently submitted Quick listings — they
   should complete in < 60s.

## Long-term

- The provider abstraction (`lib/ai/provider.ts`) lets us swap
  in a second LLM provider for failover. Phase 2 task.
- The Quick listing creator's fallback to manual is a UX
  decision — making it as seamless as possible is BACKLOG.
