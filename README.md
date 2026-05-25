# haat

> India's marketplace, to the world.

A premium global e-commerce platform that enables verified Indian sellers to reach buyers in 75+ countries — handling language, compliance, payments, and logistics so makers can focus on their craft.

**Status:** under active build — Phase 1 (Foundations).
**Audience:** internal engineering only. See `docs/` and `CLAUDE.md` for working context.

---

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router) + React 19 + TypeScript strict |
| Styling | Tailwind CSS 4 (CSS-first `@theme inline` config) |
| Database | Supabase Postgres + pgvector + Storage + Auth |
| ORM | Drizzle |
| AI | Anthropic Claude (provider-abstracted in `lib/ai/`) |
| Validation | Zod |
| Formatter / Linter | Biome 2 (replaces ESLint + Prettier) |
| Tests | Vitest + Playwright |
| Deploy (later) | Vercel + Supabase |

See [`docs/adr/`](./docs/adr/) for architecture decisions with rationale.

---

## Prerequisites

- **Node.js 22+** (`.nvmrc` pins major). On Windows, install via [nvm-windows](https://github.com/coreybutler/nvm-windows) or use the official installer.
- npm 11+
- Git

## Local setup

```sh
git clone <repo-url> haat
cd haat
npm install            # also installs git hooks via the prepare script
cp .env.example .env.local   # (created in P1.C026; fill keys)
npm run dev            # http://localhost:3000
```

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Dev server on port 3000 (Turbopack) |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | Biome check (no writes) |
| `npm run lint:fix` | Biome check with auto-fix |
| `npm run format` | Biome format (write) |
| `npm run check` | Biome + tsc (the pre-commit gate) |

## Project conventions

- **Conventional Commits**: `feat(scope): ...`, `fix(scope): ...`, `chore(scope): ...`. Chunk-tagged commits use the chunk id: `feat(p1.c042): ...`.
- **Pre-commit hook**: Husky + lint-staged runs Biome on staged files and project-wide `tsc --noEmit` if any TS file is staged.
- **i18n**: every user-visible string flows through `lib/i18n/t.ts`. No hard-coded English.
- **CSS logical properties** (`ms-*` / `me-*` / `ps-*` / `pe-*`) — never `ml`/`mr`. Future RTL support is a flag flip.
- **Branding**: see `docs/brand.md` and the Design System v2 companion. India lives in colour names (madder, brass, indigo, sage) — not in saturation.

## License

Proprietary — confidential, internal use only.
