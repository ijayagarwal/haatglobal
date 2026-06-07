# Public REST API — inventory

haat exposes a small versioned REST surface at `/api/v1/*`.
Everything else is Server Components + Server Actions; this
inventory only covers the HTTP endpoints third parties or
external systems hit. The fully-typed payloads live in code
(Zod schemas alongside each handler).

OpenAPI generation from Zod is BACKLOG (P6.C068 — manual
inventory is the MVP shape; a `zod-to-openapi` pass when the
surface stabilises).

## Authentication

| Mechanism | Scope |
| --- | --- |
| Supabase session cookie (`requireUser`) | `/api/v1/me/*`, `/api/v1/seller/*` |
| `CRON_SECRET` header | All `/api/v1/cron/*` |
| Provider webhook signature (per provider) | All `/api/v1/webhooks/*` |
| `requireAdmin` | `/api/v1/admin/*` |
| Public | `/api/v1/health`, `/api/dev/email` (dev only) |

## Endpoints

### Buyer / seller — self-service

| Endpoint | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/v1/me/export` | GET | session | GDPR Art. 15 / DPDP §11 data export (JSON stream). See `docs/compliance-posture.md`. |
| `/api/v1/me/delete-request` | POST | session | GDPR Art. 17 / DPDP §12 self-service erasure. Body: `{confirm: true, reason?: string}`. See `docs/compliance-posture.md`. |
| `/api/v1/seller/analytics/export` | GET | seller session | CSV export of seller analytics over the current date range. |
| `/api/v1/seller/monthly-statement` | GET | seller session | PDF statement for a billing month. Query: `?month=YYYY-MM`. |

### Admin

| Endpoint | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/v1/admin/gstr8` | GET | admin session | GSTR-8 CSV export. Query: `?month=YYYY-MM`. |

### Webhooks

| Endpoint | Method | Auth | Notes |
| --- | --- | --- | --- |
| `/api/v1/webhooks/razorpay` | POST | `x-razorpay-signature` HMAC-SHA256 | Payment intents. Idempotent on `payment_intent_id`. |
| `/api/v1/webhooks/stripe` | POST | `stripe-signature` (HMAC + timestamp) | Payment intents. Idempotent on event `id`. |
| `/api/v1/webhooks/paypal` | POST | PayPal cert-based verification | Idempotent on event `id`. |
| `/api/v1/webhooks/razorpayx` | POST | `x-razorpay-signature` HMAC-SHA256 | Payout state. Idempotent on payout `id`. |
| `/api/v1/webhooks/logistics/[carrier]` | POST | per-carrier (HMAC where supported, IP allowlist where not) | Tracking events. Idempotent on tracking `event_id`. |

Bad signatures return `401`. The provider's retry queue
dead-letters after its documented threshold.

### Cron

All `/api/v1/cron/*` routes are guarded by the `CRON_SECRET`
header. Optional in dev (the local cron runner sets it
automatically), required in production. Idempotent.

| Endpoint | Method | Cadence | Purpose |
| --- | --- | --- | --- |
| `/api/v1/cron/escrow-release` | POST | hourly | Release escrow holds past the 7-day buyer cooling-off window |
| `/api/v1/cron/payouts-batch` | POST | daily | Group released escrow into seller payouts |
| `/api/v1/cron/pack-reminders` | POST | hourly | 48h pack nudges + 72h support escalation |
| `/api/v1/cron/sample-nudges` | POST | daily | B2B sample → bulk-order conversion nudges (7d + 14d) |
| `/api/v1/cron/tier-demote` | POST | daily | Apply the 7-day tier-demotion window for warned sellers |
| `/api/v1/cron/notification-digest` | POST | daily | Email digest for stale unread notifications |

### Diagnostics / dev

| Endpoint | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/v1/health` | GET | public | 200 OK + version + build SHA |
| `/api/dev/email` | GET | dev only | Browse the in-memory email previews |

## Schemas

Request + response bodies are pinned with Zod schemas in the
files that define each handler. See `lib/seller/schemas.ts`,
`lib/seller/product-schemas.ts`, `lib/cart/schemas.ts`, etc.
for the canonical shapes.

## Conventions

- All endpoints under `/api/v1/*` are versioned. A breaking
  change ships under `/api/v2/*` rather than mutating an
  existing route.
- All JSON responses have `{ok: boolean, ...}` so callers can
  branch on success without parsing the status code.
- Money fields stay in **minor units** (cents / paise). The
  caller divides by 100 when displaying.
- Timestamps are ISO 8601 UTC.
- No PII in logs — the structured logger redacts emails / phones
  by default; see `lib/log.ts`.
