-- =============================================================================
-- haat — Row Level Security policy DRAFT (NOT YET APPLIED)
-- =============================================================================
-- Status: draft. Applied + refined in the security-hardening pass (P4.C081)
-- and when direct browser→Supabase reads land (e.g. Realtime notifications,
-- P5.C090).
--
-- Architecture note: our app accesses data server-side via Drizzle over the
-- direct Postgres connection (postgres role), which BYPASSES RLS. RLS is a
-- defense-in-depth layer for any access made with the anon/authenticated keys
-- from the browser (Supabase JS client). Today that's auth only — no direct
-- table reads — so these policies are forward-looking, default-deny.
--
-- Apply manually (psql / Supabase SQL editor) when ready; kept out of the
-- Drizzle migration journal so drizzle-kit never diffs/drops them.
-- =============================================================================

-- Enable RLS (default-deny once enabled — no policy = no access for anon/auth)
alter table public.users          enable row level security;
alter table public.sellers        enable row level security;
alter table public.bank_accounts  enable row level security;
alter table public.audit_logs     enable row level security;

-- ---------------------------------------------------------------------------
-- users — a user may read/update only their own row
-- ---------------------------------------------------------------------------
create policy "users_select_own" on public.users
  for select using (auth.uid() = id);

create policy "users_update_own" on public.users
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- sellers — a seller may read/update only their own profile
-- ---------------------------------------------------------------------------
create policy "sellers_select_own" on public.sellers
  for select using (auth.uid() = user_id);

create policy "sellers_update_own" on public.sellers
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Public read of published seller stories (story pages are public). Restrict
-- to the columns needed via a VIEW in practice; full-table public select is a
-- placeholder to revisit.
-- create policy "sellers_public_story" on public.sellers
--   for select using (story_published = true);

-- ---------------------------------------------------------------------------
-- bank_accounts — owner only; NEVER publicly readable (PII)
-- ---------------------------------------------------------------------------
create policy "bank_accounts_select_own" on public.bank_accounts
  for select using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- audit_logs — no anon/authenticated access at all. Admin/system reads go
-- through the service role (which bypasses RLS). No policies = locked down.
-- ---------------------------------------------------------------------------
-- (intentionally no policies)
