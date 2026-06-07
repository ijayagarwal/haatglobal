# Operational tooling — Plan P6.C071-075

Captures the soft-launch operational surface: the morning glance,
the daily war-room email, the public status page, and the
emergency-disable feature flags.

## /admin — Today

`/admin` (P4.C089 + P6.C071) renders a six-tile snapshot:

| Tile | Source | Caption |
| --- | --- | --- |
| Orders today | `orders` placed today (UTC) | — |
| Signups today | `users` created today | — |
| Refund queue | `refund_requests` in `pending` or `contested` | tone amber when > 0 |
| Supply value (INR) | `tax_ledger.taxableInrMinor` sum today | INR · minor units |
| TCS accrued (INR) | `tax_ledger.tcsInrMinor` sum today | INR · minor units |
| Support inbox | `support_tickets` in `open` or `in_progress` | tone amber when > 0 |
| AI cost · today | placeholder | Langfuse rollup BACKLOG |

Below: links to every operational queue (listings review,
sellers, users, refunds, support, tax).

Page load is sub-200ms — five aggregate queries in parallel,
no per-row scans.

## Daily war-room email

`/api/v1/cron/war-room-email` (P6.C072) builds the digest via
`lib/admin/war-room.ts` and ships it via Resend at 8am IST.

**Recipients**: `WAR_ROOM_RECIPIENTS` env (comma-separated).
Defaults to `siteInfo.email` if unset so the cron always has a
destination.

**Schedule**: Vercel Cron `0 2 * * *` (02:00 UTC ≈ 7:30 IST) —
configured in `vercel.json` once the Vercel project lands.

**Payload**: five metrics (orders, buyer signups, seller signups,
supply value, TCS) + two queues (refunds, support) + any
feature flags currently OFF. The email template
(`emails/WarRoomDigest.tsx`) ships brand-restrained — single
line per number, no charts.

**Idempotency**: keyed on `(recipient, day)`. A cron retry
within the same day is a no-op.

**Manual trigger**:
```sh
curl -X POST http://localhost:3000/api/v1/cron/war-room-email \
  -H "Authorization: Bearer $CRON_SECRET"
```

## /status — public status page

`/status` (P6.C073) is a single-page operational snapshot. Three
panels:

1. **Service health** — Web is "Operational" by definition (if
   the page renders). DB + hosting link out to Supabase /
   Vercel status pages.
2. **Integrations** — current values of `PAYMENT_PROVIDER`,
   `PAYOUT_PROVIDER`, `LOGISTICS_PROVIDER`, `KYC_PROVIDER`.
   `mock` means dev simulator; real provider keys flip these
   on launch.
3. **Feature flags** — any flag currently OFF surfaces here so
   a confused user can see "RFQ submission paused" without
   having to email support.

`dynamic = "force-dynamic"` so flags + env reads are realtime.

Sentry-driven incident feed + uptime graph are BACKLOG; the
file shape stays stable.

## Feature flags

`lib/flags/registry.ts` (pure) + `lib/flags/index.ts` (env-bound).
Six MVP flags:

| Key | Default | Purpose |
| --- | --- | --- |
| `FF_CHECKOUT_ENABLED` | on | Disable in an incident to prevent new orders |
| `FF_AI_LISTING_QUICK` | on | Disable during Anthropic outage; sellers route to manual form |
| `FF_RFQ_SUBMISSION` | on | Disable during matcher migration |
| `FF_WISHLIST` | on | Disable on regression |
| `FF_CONSENT_BANNER` | on | Disable for screenshot testing |
| `FF_PWA_INSTALL_PROMPT` | on | Disable to test the no-prompt experience |

**Default-on**: the gate exists to TURN OFF in incidents. A
typo on flip-time (e.g. `flase` instead of `false`) keeps the
feature ON — the pure reader treats any non-canonical value as
on. Canonical OFF values: `false`, `0`, `off` (case-insensitive,
whitespace-trimmed). 9 unit tests pin the truth table.

**Flipping in production**: Vercel dashboard → Settings →
Environment Variables → edit → redeploy isn't needed (the env
ripples into the next request). Document the flip in the
incident channel + post-mortem.

**Inspection**: `snapshotFlags()` returns every flag's current
state. Surfaced on `/status` (public, only OFF flags visible)
and the daily war-room digest.

**Adding a flag**: add to `FLAGS` in `lib/flags/registry.ts`,
document the env key in `.env.example`, and put it through the
6-cell matrix in the audit (default, off, typo, case, ws).
Gate consumers via `isEnabled("YOUR_FLAG")` server-side.

## Running locally

```sh
# Trigger the daily digest manually
curl -X POST http://localhost:3000/api/v1/cron/war-room-email \
  -H "Authorization: Bearer dev"

# Browse the war-room snapshot via the Today dashboard
open http://localhost:3000/admin

# Public status
open http://localhost:3000/status

# Flip a flag locally
FF_AI_LISTING_QUICK=false npm run dev
```

## Backlog

- Vercel Cron schedule in `vercel.json` once the project lands
- Sentry GraphQL → "errors today" tile on `/admin`
- Langfuse rollup → "AI cost today" tile + war-room metric
- Uptime / status history on `/status`
- `/admin/flags` admin surface with toggle history (currently
  flags are flipped via Vercel dashboard; an in-app surface
  with audit trail is a Phase 7 task)
