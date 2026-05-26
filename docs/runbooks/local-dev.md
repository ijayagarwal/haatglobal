# Runbook — local development

Everything you need to clone haat, get it running locally, and recover from the few situations that bite people.

## First-time setup (15 minutes)

```sh
# 1. Clone
git clone <repo-url> haat
cd haat

# 2. Install (auto-installs the git pre-commit hook via the `prepare` script)
npm install

# 3. Environment
cp .env.example .env.local
# Then fill the [NOW] block in .env.local:
#   NEXT_PUBLIC_SUPABASE_URL
#   NEXT_PUBLIC_SUPABASE_ANON_KEY
#   SUPABASE_SERVICE_ROLE_KEY
#   DATABASE_URL          (Transaction pooler — port 6543, ?pgbouncer=true)
#   DIRECT_URL            (Session/Direct — port 5432; used by drizzle-kit)
#   ANTHROPIC_API_KEY
# Generate ENCRYPTION_KEY:
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# 4. Apply DB migrations
npm run db:migrate

# 5. Run
npm run dev
# → http://localhost:3000
```

## The four scripts you'll use most

```sh
npm run dev              # what you run all day
npm run check            # biome + tsc + brass-guard (the pre-commit gate)
npm run test:unit        # Vitest (jsdom)
npm run test:e2e         # Playwright (auto-starts dev)
```

## Other useful scripts

```sh
npm run check:i18n       # advisory — list candidate hardcoded JSX strings
npm run db:studio        # Drizzle Studio — browse the DB in a UI
npm run db:generate      # after editing lib/db/schema/*.ts
npm run db:migrate       # apply pending migrations
npm run build            # production build
```

## Internal design showcases

| URL | Purpose |
|---|---|
| `/tokens` | Every colour, type-scale entry, radius, motion duration/easing |
| `/brand` | Wordmark variants (full / compact / dot) + Footer in context |
| `/components` | Interactive primitives (Button, Input, Pill, Dialog, Sheet, Toast) |
| `/states` | Empty / loading / error states + `/states/boom` (exercises the boundary) |
| `/api/dev/email?template=welcome-buyer` | Render an email template to HTML (dev-only) |

## Useful one-liners

```sh
# Open the email preview folder (dev provider writes here)
ls .email-previews/

# Trigger the rangoli loader by visiting any seller dashboard route
curl -I http://localhost:3000/seller    # → 307 to /login?next=/seller

# Verify the live DB connection
curl http://localhost:3000/api/v1/health
# → {"status":"ok","checks":{"database":"ok"},"timestamp":"..."}

# Confirm a security header lands
curl -I http://localhost:3000/ | grep -i strict-transport
```

## Common situations

### "Another next dev server is already running"
A previous `npm run dev` is still alive (frequent on Windows when the shell was killed mid-write).

```sh
# Find it
tasklist | grep node
# Kill all node processes (be sure nothing else important is running)
taskkill /IM node.exe /F
```

### `next build` complains about `.next/dev/types/validator.ts`
Stale build artifact, usually from killing `next dev` mid-write.

```sh
rm -rf .next
npm run build
```

### Playwright is timing out on cold routes
We use **serial workers** locally (`workers: 1`) because the dev server compiles routes on first hit and parallel cold-compile contention causes timeouts. If you re-enable parallelism, bump `expect.timeout` and `timeout` in `playwright.config.ts`, or switch the `webServer` to a production build.

### Pre-commit hook reverted my commit
That's the hook doing its job — biome or tsc found something. Read the output, fix, re-stage, re-commit. **Never bypass with `--no-verify`** — investigate why it failed.

### "Email confirmation" is in the way during signup testing
Supabase project default is *email confirmation ON*. The app handles this with a "check your email" state. For frictionless local testing, toggle it off in **Supabase Dashboard → Authentication → Sign In / Providers → Email → Confirm email**.

### `drizzle-kit migrate` shows `transformCreateStmt` noise
Benign. If migrations report `[✓] migrations applied successfully!`, you're fine. Verify by querying the DB or hitting `/api/v1/health`.

### I want to inspect an email without sending real mail
Just trigger the action (e.g., sign up) — the `PreviewProvider` writes the rendered HTML to `.email-previews/`. Or visit the dev preview route:
`http://localhost:3000/api/dev/email?template=welcome-seller`.

### Brass colour got rejected
`scripts/check-brass.mjs` enforces that `bg-brass`, `text-brass`, `border-brass` etc. only appear in `components/brand/GITagStamp.tsx`. The reservation is sacred — use `<GITagStamp />` instead.

## What lives where

```
app/                          # Next.js App Router
  (storefront)/               # buyer surface (BuyerNav + Footer)
  (auth)/                     # auth shell (centred)
  (design)/                   # internal showcases (/tokens, /brand, /components, /states, /emails)
  seller/(dashboard)/         # seller dashboard (SellerNav)
  seller/signup/              # seller onboarding (progress strip + rail)
  b2b/                        # B2B portal (B2BNav)
  auth/callback/              # OAuth + email-confirm PKCE return
  api/v1/                     # public REST (health, webhooks later)
  api/dev/                    # dev-only routes (email preview)
components/
  ui/                         # generic primitives (Button, Input, Card, Dialog, …)
  brand/                      # haat-reserved: Wordmark, GITagStamp, TierBadge, ERS, PriceBlock
  buyer/ seller/ shared/      # surface-specific composites
  auth/ cart/                 # feature groupings
lib/
  db/schema/                  # Drizzle tables + enums
  auth/                       # Supabase clients, session, RBAC, actions
  ai/                         # provider abstraction (Claude today; OpenAI ready)
  email/                      # provider abstraction + Resend + Preview + senders
  cart/ pricing/ preferences/ # feature libs
  i18n/ format ...            # cross-cutting helpers
  observability/              # captureException seam
tokens/                       # design tokens (TS source of truth)
emails/                       # React Email templates
drizzle/                      # SQL migrations + meta
tests/unit/  tests/e2e/       # Vitest + Playwright
scripts/                      # guards (check-brass, check-i18n)
docs/                         # ADRs + runbooks
```

## When something genuinely doesn't work

1. Read the error.
2. Check this runbook for that situation.
3. Read the relevant ADR in `docs/adr/`.
4. Check `BACKLOG.md` — it might be a tracked known limitation.
5. Reproduce smallest possible case before reaching for the obvious fix.
