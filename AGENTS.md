<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

---

# haat — agent working notes

This file is loaded by every Claude / agent session. Read it before doing anything.

## What this project is

**haat** is a premium global e-commerce marketplace that enables verified Indian sellers to reach buyers in 75+ countries. It is **export-only**. Every product is made in India. The brand framing is *"a premium global marketplace that happens to specialise in India,"* not *"an Indian marketplace going global"* — this framing governs every UX and design decision.

## Authoritative sources of truth

1. **Master build plan** — `C:\Users\ADMIN\.claude\plans\hey-you-the-world-buzzing-stallman.md` — the 600-chunk execution plan across 6 phases. Always check current chunk before doing work.
2. **Developer Build Spec v2.0** — the PDF the user attached; the *what* and *why* of every feature.
3. **Design System v2** — the companion HTML doc; visual direction, tokens, screen specs.
4. **ADRs** — `docs/adr/` — architecture decisions with rationale.

## Working conventions (HARD RULES)

1. **Chunk discipline** — work happens in plan-defined chunks (`P{phase}.C{chunk}`). One commit per chunk. After every 4 chunks, run a CHECKPOINT (verify, refactor, upgrade, smoke-test) before advancing.
2. **Conventional Commits** — `feat(p1.c042): ...`, `fix(...)`, `chore(...)`, `refactor(...)`, `docs(...)`.
3. **No hard-coded user-visible strings** — every label/message routes through `lib/i18n/t.ts`. English at MVP; Hindi/Arabic/French/German/Spanish later.
4. **CSS logical properties** — `ms-*`, `me-*`, `ps-*`, `pe-*`, never `ml-*`/`mr-*`. Future RTL is a flag flip.
5. **Empty / loading / error states** — every user-visible surface needs all three, per Design System §12.
6. **No emojis in code** unless the user asks. Brand uses Phosphor icons.
7. **AI provider abstraction** — never call Anthropic SDK directly outside `lib/ai/`. Everything goes through `lib/ai/provider.ts`.
8. **Mocked integrations live behind interfaces** — every external service (payment, logistics, KYC) has a `lib/integrations/<svc>/types.ts` interface; mock and real impls are interchangeable via env flag.
9. **Aadhaar OTP compliance** — for field-rep assisted onboarding, OTP is sent to the seller's phone, never the rep's. This is enforced server-side and audit-logged.
10. **Tests** — Vitest for unit/integration, Playwright for E2E. Coverage ≥75% on `lib/` per spec §20.

## Brand non-negotiables (read before any UI work)

- **Palette**: bone canvas `#F5F1EA`, ink text `#14110C`. Madder `#8B4A3C` is a guest, never a host. **Brass `#A88B5C` is reserved for GI Tag stamps — never reuse.**
- **Wordmark**: always lowercase "haat", Fraunces 300/400, ink, tight negative tracking. Never coloured.
- **Typography**: Fraunces (variable serif) for editorial/headings/prices. Inter for body/UI.
- **No festival aesthetic** — no saffron, no flag colours, no decorative borders. India lives in colour *names* (madder, brass, indigo, sage), not saturation.
- **No urgency tactics** — no countdowns, no "only 2 left", no struck-through prices. Editorial restraint everywhere.
- **Microcopy** — verb-first and specific ("Bring this home", not "Add to cart").

## Stack snapshot (real installed versions)

- Next.js **16.2.6** (App Router, Turbopack in dev) — newer than training data; consult `node_modules/next/dist/docs/`
- React **19.2.4**
- Tailwind CSS **4** — **CSS-first config** via `@import "tailwindcss"` and `@theme inline` blocks in `app/globals.css`. No `tailwind.config.ts`.
- TypeScript **5** (strict)
- Biome **2.4.15** (formatter + linter; no ESLint/Prettier)
- Drizzle ORM + Supabase Postgres + pgvector (added in P1.C026+)
- Husky 9 + lint-staged 17 (pre-commit hook)

## Local dev quickstart

```sh
npm install
npm run dev       # http://localhost:3000 (Turbopack)
npm run check     # biome + tsc (pre-commit gate)
```

## When in doubt

- Read the plan chunk before starting.
- Consult `node_modules/next/dist/docs/` for Next.js API specifics.
- Re-read this file. Re-read the Design System v2 if doing UI.
- Ask the user if a decision is genuinely ambiguous — don't guess.
