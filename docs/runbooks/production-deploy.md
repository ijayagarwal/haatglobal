# Production deployment runbook

Plan P6.C096. The path from local clean build to a live
soft-launch URL. Assumes Supabase Pro is already provisioned.

## Pre-flight

- [ ] Local clean build passes: `npm run check && npm run test:unit && npm run build`
- [ ] All Phase 6 readiness docs reviewed
- [ ] Founder sign-off captured (the v1.0-mvp tag commit is the
      gate)
- [ ] DNS records ready: apex + www both pointing where Vercel
      asks them to

## Step 1 — Supabase Pro project provisioning

The user has Supabase Pro. Provision a new project (or
re-target the existing dev project):

1. Supabase dashboard → New project
   - Name: `haat-production`
   - Region: `ap-south-1` (Mumbai) — closest to the seller
     base
   - Plan: Pro
   - Compute add-on: start at small; scale when load test
     justifies
2. Database settings:
   - **Enable point-in-time recovery** (Pro feature — required
     for the RPO 1h commitment in `docs/data-integrity.md`)
   - Set strong DB password; record in 1Password
   - Connection pooling: Transaction mode for the runtime
     `DATABASE_URL`, Session mode for migrations
3. Auth settings:
   - Email confirmations required
   - JWT expiry: 1 hour (default)
   - Allowed redirect URLs: `https://www.ganges.world/auth/callback`
   - Site URL: `https://www.ganges.world`
4. Storage settings:
   - Buckets: `products`, `story`, `kyc` — all created
     server-side on first write (per `lib/storage/products.ts`
     `ensureProductsBucket`)
   - Bucket policies: `kyc` private; `products` + `story`
     public-read
5. Database extensions: enable `pgvector` (needed for the
   semantic-search embeddings in `lib/search/semantic.ts`)
6. Apply migrations:
   ```sh
   DATABASE_URL='postgresql://…direct…' npm run db:migrate
   ```
   Uses the session-mode connection string (migrations need a
   real session, not the transaction pooler).
7. Seed categories (the only seed required in prod — products
   come from real sellers):
   ```sh
   DATABASE_URL='postgresql://…direct…' npm run db:seed:categories
   ```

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
NEXT_PUBLIC_APP_URL=https://www.ganges.world

# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
DATABASE_URL=<transaction-pooler-url>
DIRECT_DATABASE_URL=<session-mode-url>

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
| Razorpay | `https://www.ganges.world/api/v1/webhooks/razorpay` |
| Stripe | `https://www.ganges.world/api/v1/webhooks/stripe` |
| PayPal | `https://www.ganges.world/api/v1/webhooks/paypal` |
| RazorpayX | `https://www.ganges.world/api/v1/webhooks/razorpayx` |
| Logistics (per carrier) | `https://www.ganges.world/api/v1/webhooks/logistics/{carrier}` |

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

1. Apex (`ganges.world`): A record → Vercel's recommended IP
2. WWW (`www.ganges.world`): CNAME → `cname.vercel-dns.com`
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
- [ ] Lighthouse against `https://www.ganges.world` hits the
      `lighthouserc.json` thresholds
- [ ] Founder sign-off recorded in the v1.0-mvp tag commit
      message
