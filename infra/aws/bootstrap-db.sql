-- haat - one-time setup of the RDS database, run as the RDS master user
-- right after main.yaml creates the instance (infra/aws/README.md, step 7).
-- Safe to re-run: every statement checks or tolerates existing state.
--
--   psql "host=<endpoint> port=5432 dbname=haat user=haat_admin sslmode=require" -v app_password=<generated> -f infra/aws/bootstrap-db.sql
--
-- After this, haat_app owns the database and the public schema, so Drizzle
-- migrations and the cutover restore run as haat_app. The master user is
-- kept for administration only.

\set ON_ERROR_STOP on

\if :{?app_password}
\else
  \echo 'Missing the haat_app password. Pass it with: -v app_password=<generated>'
  \quit
\endif

-- The application role. psql cannot interpolate a variable inside a DO block,
-- so the "create if missing" step goes through \gexec.
SELECT 'CREATE ROLE haat_app LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'haat_app') \gexec
ALTER ROLE haat_app WITH LOGIN PASSWORD :'app_password';

-- The RDS master is not a true superuser: it has to be a member of haat_app
-- before it can hand ownership to it.
GRANT haat_app TO CURRENT_USER;

-- Extensions in the same schemas as on Supabase: vector in public,
-- pgcrypto and uuid-ossp in their own "extensions" schema.
CREATE SCHEMA IF NOT EXISTS extensions;
GRANT USAGE ON SCHEMA extensions TO haat_app;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
ALTER DATABASE haat SET search_path = "$user", public, extensions;

-- Supabase-only roles that earlier migrations GRANT to and REVOKE from
-- (ADR-013, ADR-014). Placeholders only: they cannot log in and own nothing.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN;
  END IF;
END
$$;

-- Ownership last.
ALTER DATABASE haat OWNER TO haat_app;
ALTER SCHEMA public OWNER TO haat_app;

\echo 'Bootstrap complete: haat_app owns database haat and schema public.'
