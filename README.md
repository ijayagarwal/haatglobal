# haat

> India's marketplace, to the world.

A premium global e-commerce platform that enables verified Indian sellers to reach buyers in 75+ countries — handling language, compliance, payments, and logistics so makers can focus on their craft.

**Status:** Phase 5 (B2B + trust + reviews) complete and tagged `v0.5-phase5`. Phase 6 (admin · compliance · readiness) in progress — see the chunks log in `docs/adr/` and the per-stretch readiness docs (`perf-budgets.md`, `a11y-audit.md`, `cross-browser-readiness.md`, `seo-readiness.md`, `compliance-posture.md`, `security-audit.md`, `data-integrity.md`).
**Audience:** internal engineering only. See `docs/`, `AGENTS.md`, and `CLAUDE.md` for working context.

---

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js **16.2** (App Router · Turbopack) + React **19.2** + TypeScript strict |
| Styling | Tailwind CSS **4** (CSS-first `@theme` config in `app/globals.css`) |
| Database | Supabase Postgres + Auth + Storage (Mumbai · `ap-south-1`) |
| ORM | Drizzle |
| AI | Anthropic Claude (provider-abstracted in `lib/ai/`) |
| Validation | Zod |
| Formatter / Linter | Biome 2 (replaces ESLint + Prettier) |
| Tests | Vitest (unit) + Playwright (E2E) |
| Email | Resend + React Email (provider-abstracted; dev writes to `.email-previews/`) |
| Auth + session | `@supabase/ssr` (getAll/setAll cookie API) refreshed in `proxy.ts` |
| Deploy | AWS (`infra/aws/`) + Supabase |

See [`docs/adr/`](./docs/adr/) for architecture decisions with full rationale.

---

## Prerequisites

- **Node.js 22+** (`.nvmrc` pins major). On Windows, install via [nvm-windows](https://github.com/coreybutler/nvm-windows) or the official installer.
- npm 11+
- Git
- A Supabase project (Mumbai region recommended)
- An Anthropic API key

## Local setup

```sh
git clone <repo-url> haat
cd haat
npm install                       # also installs the git pre-commit hook
cp .env.example .env.local        # then fill the [NOW] block with real values
npm run db:migrate                # applies all Drizzle migrations
npm run dev                       # http://localhost:3000
```

Full walkthrough: [`docs/runbooks/local-dev.md`](./docs/runbooks/local-dev.md).

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Dev server on port 3000 (Turbopack) |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` / `lint:fix` | Biome check (write) |
| `npm run format` | Biome format (write) |
| `npm run check` | **The pre-commit gate**: biome + tsc + brass-guard + logical-css guard + use-server guard |
| `npm run check:i18n` | Advisory scan of hardcoded JSX strings |
| `npm run guard:brass` | Enforce `brass` colour usage only in `GITagStamp` |
| `npm run guard:logical-css` | Enforce logical CSS (no `ml-*`/`mr-*`/`left-*`/`right-*`) |
| `npm run analyze` | Bundle-size treemap (`ANALYZE=true next build`) — P6.C022 |
| `npm run lighthouse` | Lighthouse CI against `npm start` — P6.C021 |
| `npm run compliance:purge` | Daily hard-purge sweep for soft-deleted users — P6.C064 |
| `npm run test` / `test:unit` | Vitest run |
| `npm run test:watch` | Vitest watch |
| `npm run test:e2e` | Playwright (auto-starts dev) |
| `npm run db:generate` | Generate a Drizzle migration from schema changes |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:push` | Push schema directly (dev only — prefer migrate) |
| `npm run db:studio` | Drizzle Studio (browse the DB) |

## Project conventions

- **Conventional Commits, chunk-tagged**: `feat(p1.c042): ...`, `fix(...)`, `chore(p1.c020-ckpt): ...`. One commit per chunk; every 5th chunk is a checkpoint commit that verifies the prior four.
- **Pre-commit hook (Husky + lint-staged)**: Biome auto-fix on staged files + project-wide `tsc --noEmit` if any TS/TSX is staged. Failures auto-revert the commit.
- **Brass guard** (`scripts/check-brass.mjs`): the `brass` colour palette is reserved for `<GITagStamp />` only. The script enforces it across the codebase and runs in `npm run check`.
- **i18n**: every new user-visible string goes through `lib/i18n/t.ts`. Existing strings migrate incrementally (advisory scan: `npm run check:i18n`).
- **CSS logical properties** (`ms-*` / `me-*` / `ps-*` / `pe-*`) — never `ml`/`mr`. Future RTL support is a flag flip.
- **Branding**: see the Design System v2 doc. India lives in colour *names* (madder, brass, indigo, sage) — never in saturation. The wordmark is ink-only.
- **Server boundaries**: any module that must not be imported client-side opens with `import "server-only"`.
- **Mocked integrations live behind interfaces**: payment, logistics, KYC are mocked at MVP; swapping to real is a one-file change.

## Phase 4 integrations — env + webhook setup

The payment, payout, and logistics provider seams are all
env-switchable. The `mock` value of each works locally without
any third-party signup. Real providers wire in via per-provider
env blocks documented in `.env.example`.

### Payment providers

`PAYMENT_PROVIDER=mock|razorpay|stripe|paypal` selects the
active PaymentProvider. All four implement the same
Stripe-shaped `createIntent → confirmIntent → webhookHandler`
lifecycle.

- **Razorpay International (test mode)**: `RAZORPAY_KEY_ID`,
  `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`,
  `NEXT_PUBLIC_RAZORPAY_KEY_ID`. Webhook URL: `/api/v1/webhooks/razorpay`.
- **Stripe (test mode)**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`. Webhook URL:
  `/api/v1/webhooks/stripe`.
- **PayPal (sandbox)**: `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`,
  `PAYPAL_WEBHOOK_ID`, `NEXT_PUBLIC_PAYPAL_CLIENT_ID`, `PAYPAL_ENV=sandbox`.
  Webhook URL: `/api/v1/webhooks/paypal`.

### Payout provider (seller settlement)

`PAYOUT_PROVIDER=mock|razorpayx`. RazorpayX needs
`RAZORPAYX_ACCOUNT_NUMBER`, `RAZORPAYX_KEY_ID`,
`RAZORPAYX_KEY_SECRET`, `RAZORPAYX_WEBHOOK_SECRET`. Webhook URL:
`/api/v1/webhooks/razorpayx`.

### Logistics providers

`LOGISTICS_PROVIDER=mock|xindus|dhl|fedex|indiapost|multi`. The
`multi` value fans rate quotes across every carrier with full
credentials in env and picks the cheapest valid quote. Webhook
URL: `/api/v1/webhooks/logistics/[carrier]` (single dynamic
route accepting `dhl|fedex|indiapost|xindus|mock`), guarded by
`LOGISTICS_WEBHOOK_SECRET` shared across carriers at MVP.

### Cron endpoints

All `/api/v1/cron/*` POST routes are guarded by `CRON_SECRET`
(optional in dev, required in production). Routes:

- `escrow-release` — releases held escrow funds past the buyer
  cooling-off window
- `payouts-batch` — daily seller payout creation
- `pack-reminders` — 48h pack nudges + 72h support escalation

### Local webhook testing (ngrok)

PSP and carrier webhooks need a public URL. The recommended
local-dev pattern is [ngrok](https://ngrok.com/):

```sh
ngrok http 3000
# Use the https://*.ngrok-free.app URL in each provider's
# dashboard as the webhook destination. The signing secret
# the dashboard generates goes into .env.local.
```

## Surfaces

| URL | Surface | Nav |
|---|---|---|
| `/` | Buyer storefront | BuyerNav + Footer |
| `/cart`, `/account` | Buyer | BuyerNav + Footer |
| `/seller` and `/seller/{listings,orders,payouts,analytics,settings}` | Seller dashboard | SellerNav (mobile bottom tab bar) |
| `/seller/signup/{account,business,identity,gst,bank}` | Seller onboarding | Progress strip + checklist rail |
| `/b2b` | Business / procurement | B2BNav (indigo strip) + Footer |
| `/signup`, `/login`, `/account` | Auth | Centred shell |
| `/tokens`, `/brand`, `/components`, `/states` | Internal design showcases | Bare |

## License

Proprietary — confidential, internal use only.
