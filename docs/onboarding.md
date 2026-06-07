# Engineering onboarding

Welcome. This is the file to read before anything else if you
are new to haat. Goal: stand up the project locally and ship a
small change within a day.

## Day 1 — Up and running

### Read these, in order

1. `AGENTS.md` — the project's hard rules + brand
   non-negotiables. The most important file. (Symlinked by
   `CLAUDE.md` so AI assistants get the same context.)
2. This file.
3. `README.md` — stack + scripts + setup walkthrough.
4. `docs/runbooks/local-dev.md` — full local setup steps.
5. Skim `docs/adr/` — architecture decisions with rationale.

### Get the dev server running

```sh
git clone <repo-url> haat
cd haat
nvm use                     # picks up .nvmrc → Node 22+
npm install
cp .env.example .env.local  # then fill the [NOW] block
npm run db:migrate
npm run dev
```

Open http://localhost:3000. You should see the buyer storefront.

### Run the gates

```sh
npm run check         # biome + tsc + brass-guard + logical-css
npm run test:unit     # ~1170 unit tests
npm run test:e2e      # Playwright cross-browser smoke
```

If any of these don't pass on a clean clone, file an issue
before doing anything else.

## Day 1 — The shape of the codebase

```
app/
  (storefront)/   Buyer surface (catalogue, cart, checkout, account)
  seller/         Seller dashboard + onboarding
  b2b/            B2B procurement
  admin/          Internal ops (gated to type=admin)
  field-rep/     Assisted onboarding tool (gated to type=field_rep)
  api/v1/         Versioned REST surface (see docs/api/)

components/
  ui/             Primitives (Button, Input, Dialog, Sheet, ...)
  brand/          haat-specific atoms (Wordmark, GITagStamp, TierBadge, ERS)
  buyer/          Storefront-only components
  seller/         Seller-only components
  shared/         Cross-surface (Nav, Footer, pickers)

lib/
  auth/           Supabase session helpers + require* gates
  db/             Drizzle schema + client
  ai/             Provider abstraction; never call Anthropic SDK directly elsewhere
  i18n/           t() + Intl format helpers
  observability/  Analytics + Sentry + Langfuse + log
  integrations/   payment, logistics, kyc — interface-driven, mockable
  ...

docs/             You are here
  adr/            Architecture decision records
  api/            Public REST inventory
  runbooks/       Incident response, AI outage, seller verification
  *.md            Per-stretch readiness docs (perf, a11y, seo, etc.)

tests/
  unit/           Vitest, pure logic + boundary tests
  e2e/            Playwright, full flows + cross-browser smoke
```

## Day 1 — Ship a small change

Find a `[ ]` item in `BACKLOG.md` tagged "good first issue" (if
there isn't one, ask the maintainer to add one) and:

1. Branch from `main`: `git checkout -b feat/your-name`
2. Make the change.
3. Run `npm run check && npm run test:unit`.
4. Commit using Conventional Commits with the chunk tag. See
   `git log --oneline -5` for the pattern.
5. Push and open a PR.

### What "good first issue" looks like

- Adding a copy refinement that routes through `t()`.
- Tightening a Zod schema.
- Adding a missing index in `lib/db/schema/*.ts` for a slow
  query you found.
- Writing a unit test for a pure helper.

## Project rules to internalise

These are the AGENTS.md hard rules:

- **Chunk discipline** — work happens in plan-defined chunks
  (`P{phase}.C{chunk}`). See the master plan at
  `C:\Users\ADMIN\.claude\plans\hey-you-the-world-buzzing-stallman.md`
  (Windows path — adjust for your env).
- **One commit per chunk**, Conventional Commits with chunk
  tag: `feat(p6.c042): ...`, `chore(p6.c020-ckpt): ...`.
- **CSS logical properties only** — `ms-*`, `me-*`, `ps-*`,
  `pe-*`, `text-start`, `text-end`. The `npm run
  guard:logical-css` script fails the build on physical CSS.
- **Brass is sacred** — only used by `<GITagStamp />`. The
  `npm run guard:brass` script enforces.
- **i18n at the boundary** — every user-visible string through
  `t()`. New code must follow the rule; the ~1330 legacy
  strings migrate alongside the Hindi bundle in Phase 1.5.
- **AI provider abstraction** — never call Anthropic SDK
  directly outside `lib/ai/`. Use the `LlmProvider` seam.
- **Mocked integrations behind interfaces** — every external
  service has `lib/integrations/<svc>/types.ts`. Mock + real
  impls are interchangeable via env flag.
- **No urgency tactics** — no countdowns, no "only 2 left", no
  struck-through prices. Editorial restraint everywhere.

## Common tasks — pointers

| Want to | Look at |
| --- | --- |
| Add a server-side mutation | `lib/<domain>/actions.ts` + a `require*` gate |
| Add a Route Handler | `app/api/v1/<surface>/route.ts` |
| Add a schema | `lib/db/schema/<table>.ts` + `npm run db:generate` |
| Add a buyer page | `app/(storefront)/<route>/page.tsx` |
| Add an admin page | `app/admin/<route>/page.tsx` |
| Add a brand component | `components/brand/<X>.tsx` |
| Add a webhook | `app/api/v1/webhooks/<provider>/route.ts` + sig verify |
| Add a cron | `app/api/v1/cron/<job>/route.ts` + `CRON_SECRET` gate |
| Add a test | `tests/unit/<topic>.test.ts` |
| Document a decision | `docs/adr/ADR-NNN-<topic>.md` |

## When stuck

- Read the closest ADR in `docs/adr/`. Most cross-cutting
  decisions are written down.
- Check the per-stretch readiness docs (perf, a11y, seo,
  compliance, security, data-integrity, cross-browser, pwa,
  i18n) — the answer is often there.
- Ask. Async-first in writing so the answer becomes the doc.
