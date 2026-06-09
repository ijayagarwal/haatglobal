# Production deployment runbook

Plan P6.C096. The path from local clean build to a live
soft-launch URL. **Updated**: the existing Supabase project
is already upgraded to **Pro**, already connected to local
dev (`.env.local` has working keys), and 37 migrations have
already been applied to it. The remaining work is turning
on Pro-only safety nets, swapping the runtime over to a
pooled connection, and pointing Vercel at the same project.

## Pre-flight

- [ ] Local clean build passes: `npm run check && npm run test:unit && npm run build`
- [ ] `git tag --list` shows `v1.0-mvp`
- [ ] All Phase 6 readiness docs reviewed
- [ ] Founder sign-off captured (the v1.0-mvp tag commit is the
      gate)
- [ ] DNS records ready: apex + www both pointing where Vercel
      asks them to

## Step 1 — Supabase Pro hardening (existing project)

The Supabase project that local dev hits is already on Pro;
the dev keys in `.env.local` are the same keys production will
use. The remaining work in the Supabase dashboard:

### 1a — Turn on the Pro-only safety nets

1. **Point-in-time recovery (PITR)** — Settings → Database →
   Backups → enable PITR. This is the RPO 1h commitment in
   `docs/data-integrity.md`; without it the runbook there is
   honest fiction.
2. **Daily snapshot retention** — confirm 7 days (Pro default).
3. **Compute size** — start at the Pro default; the war-room
   digest's `Database (Supabase)` row will surface load if it
   creeps up. Scale when sustained CPU > 60% or connection
   count > 50.
4. **Read replicas** — skip at MVP. Wire one in if `EXPLAIN
   ANALYZE` on the homepage data loader (P6.C023 indices) ever
   pushes past 200ms.

### 1b — Connection strings

The project exposes two strings under Settings → Database →
Connection string:

- **Pooled (port 6543, mode=transaction)** → use for runtime
  `DATABASE_URL`. This is the value Vercel sees at request
  time. Append `?pgbouncer=true&connection_limit=1` for
  serverless safety.
- **Direct (port 5432)** → use for `DIRECT_URL`.
  `drizzle.config.ts` already prefers `DIRECT_URL` for
  migrations; the deploy reuses that env var.

Both URLs use the same DB password — the password the project
was created with. Already in `.env.local`; copy verbatim to
Vercel.

### 1c — Auth settings (one-time, dashboard)

- Site URL: `https://haatglobal.com`
- Additional redirect URLs:
  - `https://haatglobal.com/auth/callback`
  - `https://*-<vercel-project-slug>.vercel.app/auth/callback`
    (preview deploys — wildcard match; replace
    `<vercel-project-slug>` with the project name you choose
    in Vercel, e.g. `haat`)
- Email confirmations: required
- JWT expiry: 1 hour (default)

### 1d — Storage buckets (probably already set up)

The buckets `products`, `story`, `kyc` get auto-provisioned on
first write via `lib/storage/products.ts` `ensureProductsBucket`.
Local dev has already triggered this against the connected
project, so in production they exist. Confirm via Storage tab
in the dashboard. Policies:

- `kyc` → private
- `products` + `story` → public-read

### 1e — Database extensions

`pgvector` ships enabled by default on new Pro projects and
the embeddings in `lib/search/semantic.ts` have been writing
to it locally — already on.

### 1f — Migrations

37 migrations have already been applied to the connected
project from local dev (`drizzle/__drizzle_migrations` carries
the history). No migration step needed at deploy time.

Sanity check before flipping prod:

```sh
# From local with .env.local pointing at the same project:
npx drizzle-kit check
# Reports "schema up to date" — means prod schema matches code
```

### 1g — Seed categories (one-time)

The only seed required in prod (products come from real
sellers). Already run locally; verify in the dashboard's Table
Editor → `categories` → 12 rows.

If missing:

```sh
npm run db:seed:categories
```

(reads `.env.local`; against the connected Pro project).

## Step 2 — Vercel project provisioning

1. Vercel dashboard → New project → import the haat repo
2. Framework preset: Next.js (auto-detected)
3. Build command: `npm run build`
4. Install command: `npm install`
5. Node version: 22.x

### Env vars — required for first deploy

Copy from `.env.example` `[NOW]` block. The bare minimum:

```
NODE_ENV=production
NEXT_PUBLIC_APP_URL=https://haatglobal.com

# Supabase — same project as local dev. Pull anon + service
# role from Settings → API; pull DATABASE_URL (pooled) +
# DIRECT_URL (session) from Settings → Database → Connection
# string. The connection password is the one set when the
# project was created (already in .env.local).
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
DATABASE_URL=<pooled, port 6543, ?pgbouncer=true&connection_limit=1>
DIRECT_URL=<direct, port 5432>

# Anthropic
ANTHROPIC_API_KEY=<key>
ANTHROPIC_MODEL=claude-opus-4-7

# Resend
RESEND_API_KEY=<key>
RESEND_FROM=haat <jay@ganges.world>

# Cron + ops
CRON_SECRET=<random-32-bytes>
WAR_ROOM_RECIPIENTS=jay@ganges.world

# Integration providers (test-mode at MVP)
PAYMENT_PROVIDER=razorpay
PAYOUT_PROVIDER=razorpayx
LOGISTICS_PROVIDER=multi
KYC_PROVIDER=mock

# Razorpay keys (test mode)
RAZORPAY_KEY_ID=rzp_test_…
RAZORPAY_KEY_SECRET=<secret>
RAZORPAY_WEBHOOK_SECRET=<secret>
NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_…

# Stripe keys (test mode — for routing A/B)
STRIPE_SECRET_KEY=sk_test_…
STRIPE_WEBHOOK_SECRET=<secret>
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_…
STRIPE_ROUTE_PCT=0

# Logistics
LOGISTICS_WEBHOOK_SECRET=<random>

# Sentry (optional)
NEXT_PUBLIC_SENTRY_DSN=<dsn>
SENTRY_AUTH_TOKEN=<token>
```

### Feature flags

Default-on; only set when you need to turn one off in an
incident. See `lib/flags/registry.ts` for the full list:

- `FF_CHECKOUT_ENABLED`
- `FF_AI_LISTING_QUICK`
- `FF_RFQ_SUBMISSION`
- `FF_WISHLIST`
- `FF_CONSENT_BANNER`
- `FF_PWA_INSTALL_PROMPT`

## Step 3 — Webhook URLs to register

After the first deploy succeeds, register webhook destinations
in each provider dashboard:

| Provider | URL |
| --- | --- |
| Razorpay | `https://haatglobal.com/api/v1/webhooks/razorpay` |
| Stripe | `https://haatglobal.com/api/v1/webhooks/stripe` |
| PayPal | `https://haatglobal.com/api/v1/webhooks/paypal` |
| RazorpayX | `https://haatglobal.com/api/v1/webhooks/razorpayx` |
| Logistics (per carrier) | `https://haatglobal.com/api/v1/webhooks/logistics/{carrier}` |

Each provider mints a signing secret on save; copy that into
the matching `*_WEBHOOK_SECRET` env var + redeploy.

## Step 4 — Vercel Cron

Create `vercel.json` at the repo root (BACKLOG — file doesn't
exist yet, since cron schedules are first-class to deployment):

```json
{
  "crons": [
    { "path": "/api/v1/cron/escrow-release", "schedule": "0 * * * *" },
    { "path": "/api/v1/cron/payouts-batch", "schedule": "0 2 * * *" },
    { "path": "/api/v1/cron/pack-reminders", "schedule": "0 * * * *" },
    { "path": "/api/v1/cron/sample-nudges", "schedule": "0 3 * * *" },
    { "path": "/api/v1/cron/tier-demote", "schedule": "0 4 * * *" },
    { "path": "/api/v1/cron/notification-digest", "schedule": "0 5 * * *" },
    { "path": "/api/v1/cron/war-room-email", "schedule": "30 2 * * *" },
    { "path": "/api/v1/cron/lifecycle-nudges", "schedule": "0 6 * * *" }
  ]
}
```

Vercel's cron auto-attaches the `Authorization: Bearer
$CRON_SECRET` header so the existing auth check Just Works.

## Step 5 — DNS

1. Apex (`haatglobal.com`): A record → Vercel's recommended IP
   (or, if your registrar supports it, ALIAS / ANAME → Vercel's
   target — same effect, cleaner). Vercel will display the
   exact value when you add the domain.
2. WWW (`www.haatglobal.com`): CNAME → `cname.vercel-dns.com`.
   Configure as a redirect to the apex in Vercel Domains so the
   canonical surface stays `haatglobal.com`.
3. Verify in Vercel dashboard → Domains
4. SSL provisioning is automatic; wait ~5 minutes

## Step 6 — First production smoke

Per `docs/runbooks/production-smoke.md` (P6.C097). Don't
publicise the URL until smoke passes end-to-end.

## Rollback

If anything goes sideways:

- **Application-level**: Vercel dashboard → Deployments → click
  any prior deploy → "Promote to production". 30 seconds.
- **Database-level**: per `docs/runbooks/migration-rollback.md`
  — restore from PITR or snapshot. 30-90 minutes.

## Post-deploy checklist

- [ ] `/status` page renders, all integrations show their real
      provider names (not `mock`)
- [ ] `/api/v1/health` returns 200
- [ ] `/sitemap.xml` builds with at least the static routes
- [ ] `/robots.txt` returns
- [ ] OG image renders: `/opengraph-image`
- [ ] Lighthouse against `https://haatglobal.com` hits the
      `lighthouserc.json` thresholds
- [ ] Founder sign-off recorded in the v1.0-mvp tag commit
      message
