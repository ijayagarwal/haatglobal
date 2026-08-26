# ADR-013 — Row Level Security on every public table

**Status:** Accepted
**Date:** 2026-08-20

## Context

RLS had never been enabled on any table. A draft policy file
(`drizzle/rls.sql`) covering four tables had sat unapplied since P4, on the
reasoning recorded in its own header: the application accesses data
server-side through Drizzle as the `postgres` role, which has `BYPASSRLS`, so
policies "are forward-looking".

That reasoning was correct about the application and wrong about the exposure.
It accounted for the door haat uses and not the door Supabase opens on its
own.

Supabase exposes the `public` schema over PostgREST at
`https://<project>.supabase.co/rest/v1/`, and grants `anon` and
`authenticated` on tables created in that schema by default. Migrations run as
`postgres`, so every table Drizzle created inherited those grants.
`NEXT_PUBLIC_SUPABASE_ANON_KEY` is shipped inside the client bundle — that is
what the `NEXT_PUBLIC_` prefix means and it is correct that it is public.

Audited on 2026-08-20 against the live database, the state was:

- 50 tables in `public`, **0** with RLS enabled
- 100 grant rows to `anon` / `authenticated`, each carrying
  `SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER`
- included: `bank_accounts`, `users`, `audit_logs`, `orders`, `payouts`,
  `tax_ledger`, `escrow_holds`, `buyer_payment_methods`

Anyone who opened haatglobal.com, read the anon key out of the page source,
and issued one HTTP request could read every bank account, every user's email
and phone, every order and every audit log — and could have deleted them.

## Decision

**RLS is enabled on every table in `public`, with no policies.**

RLS with no policies is default-deny. Because the application connects as a
role that bypasses RLS, this changes nothing about how haat behaves and
everything about what the anon key can reach.

**The `anon` / `authenticated` grants are revoked**, including the schema
default privileges so new tables do not inherit them. RLS alone would have
been sufficient for the reachable operations, but a role that should never
have held `DELETE` on `bank_accounts` should not keep holding it. Two
independent things now have to fail for the data to be exposed, rather than
one.

**No policies are written.** Nothing in this codebase reads a table from the
browser: the Supabase JS client is used for authentication only, and there is
not one `.from(...)` call in any client component. A policy granting access
that nothing needs is not defence in depth, it is attack surface with a
comment on it. Templates for the day a browser genuinely needs a direct read —
Realtime notifications is the likely first case — are in `drizzle/rls.sql`,
inert.

**`FORCE ROW LEVEL SECURITY` is never used.** FORCE applies policies to the
table owner, which is the role the application connects as. Forcing it would
take haat offline in the most confusing way available: every query returning
zero rows, no error raised, nothing in the logs. `scripts/rls.mjs` reports it
as a warning if it ever appears.

## Implementation

`scripts/rls.mjs`, wired to `npm run db:rls` (audit) and `npm run db:rls:apply`
(apply).

The applier reads the live table list rather than a hand-maintained one, so a
table added next month is covered without anyone remembering to edit a file — a
hand-maintained list is exactly the artefact that goes stale.

It refuses to run when the connected role does not bypass RLS. Enabling RLS
from a non-bypassing role would leave the application unable to read its own
data, silently and with no error, which is the one failure mode a
default-deny posture must not cause.

## Verification

After applying, against the live project:

| Check | Result |
| --- | --- |
| Tables with RLS | 50 / 50 |
| Server-role read of `users` | 157 rows — unchanged |
| Server-role read of `products` | 158 rows — unchanged |
| Anon-key `GET /rest/v1/bank_accounts` | `401` — permission denied |
| Anon-key `GET /rest/v1/users` | `401` — permission denied |
| Anon-key `GET /rest/v1/audit_logs` | `401` — permission denied |
| Anon-key `GET /rest/v1/orders` | `401` — permission denied |
| Anon-key `GET /rest/v1/products` | `401` — permission denied |

## Consequences

- `npm run db:rls` is the audit and should be run after any migration that adds
  a table. It exits non-zero on a gap.
- Adding a browser-side read now takes two deliberate steps: a `GRANT` and a
  policy. A policy without a grant still denies. This is documented at the
  point of use in `drizzle/rls.sql`, because it is an unpleasant thing to
  debug from first principles.
- `drizzle-kit` does not manage any of this. It stays out of the migration
  journal so a future `generate` never diffs or drops a policy it did not
  create.

## What this does not address

RLS is not a substitute for authorisation in the application. Every Server
Action still has to check who is calling it, because the server bypasses RLS
by design. RLS is the backstop for the door the application does not use, not
the lock on the one it does.
