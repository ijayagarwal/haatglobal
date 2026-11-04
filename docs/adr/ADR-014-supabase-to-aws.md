# ADR-014 — Move the data layer from Supabase to AWS

**Status:** Accepted
**Date:** 2026-11-03

## Context

Supabase does three jobs for haat. Measured read-only against production on
2026-11-03:

| Job | What is there |
| --- | --- |
| Postgres | 17.6, 23 MB on disk (`public` is 6.7 MB), 58 tables, 65 Drizzle migrations, `vector` 0.8.0, `pgcrypto`, `uuid-ossp`. No triggers, foreign keys or RLS policies tie `public` to Supabase's `auth` or `storage` schemas. Every UUID default is core `gen_random_uuid()`. Vault is empty. |
| Auth | 192 users in `auth.users`: 148 with a bcrypt password, 49 Google identities, 0 MFA factors. `public.users` has 196 rows (5 with no auth row, 1 auth row with no profile). |
| Storage | 5 buckets, ~1,017 objects, ~255 MB: `products` 954 (207 MB, public), `site-media` 13 (41 MB, public), `story` 13 (public), `kyc` 25 (private), `docs` 12 (private). `refund-evidence` and the story-video bucket are created lazily and do not exist yet. |

960 rows store absolute `https://<ref>.supabase.co/storage/v1/object/public/…`
URLs (`product_media.url` 945, `hero_slides` 6, `recognition_logos.href` 1,
`order_items.photo_url_snapshot` 8). Nothing stores the custom
`auth.haatglobal.com` host.

In code, Supabase is reached from 5 auth files and 8 storage modules. The
other 137 files that need a user go through `lib/auth/session.ts`. Browsers
upload with a plain `PUT` to a server-minted signed URL and never talk to
Supabase directly for data.

haat has AWS credits. Sellers are in India; the first go-to-market country is
the UK.

## Decision

**The data layer moves to AWS; the app stays on Vercel.**

1. **Postgres → Amazon RDS for PostgreSQL 17, London (`eu-west-2`), Multi-AZ.**
   Storage encrypted, deletion protection on, automated backups kept 14 days,
   and **automated backups replicated to Mumbai (`ap-south-1`)**. Indian law
   requires a daily backup copy of electronic books of account on servers in
   India (Companies (Accounts) Rules 2014, rule 3(5), as amended 2022), and
   the replica doubles as disaster recovery.
2. **Vercel functions move to London (`lhr1`)** so the app and the database sit
   together. Pages render many queries in sequence; co-location is what fixes
   today's 1.5–3 s loads. UK buyers get the shortest path. Sellers and the haat
   team in India pay one long round trip per page (about 120 ms), not one per
   query.
3. **Files → S3 in London behind CloudFront.** One public-media bucket, read
   only through CloudFront (origin access control), and one private bucket
   (KMS-encrypted, read through short-lived presigned URLs). Object keys keep
   today's `<bucket>/<key>` shape, so canonical paths stored in the database do
   not change. Both buckets replicate to Mumbai. Uploads stay browser-direct
   with presigned `PUT` URLs.
4. **Auth → Better Auth inside the app, with its tables in RDS.** Users are
   imported with their **existing UUIDs**, email, verified flag, **bcrypt
   hashes** and Google account links, so nobody resets a password. Imported
   hashes are verified with bcrypt and re-hashed on next sign-in. Everyone
   signs in once more after the switch. Magic-link and confirmation email
   goes through Resend. `public.users` stays the profile table, keyed by the
   same id.
5. **Switches, not rewrites.** `STORAGE_PROVIDER` (`supabase` | `s3`) and
   `AUTH_PROVIDER` (`supabase` | `haat`) select the implementation, so the
   cutover is an environment change and so is the rollback.
6. **Cutover in a maintenance window.** The site goes read-only for about
   30–45 minutes at a quiet hour. Then: `pg_dump` from Supabase, restore to
   RDS, import auth, sync files, rewrite the 960 stored URLs, and verify. Row
   counts and an md5 of every table's ordered rows must match. Per-bucket
   object counts and sizes must match. Then the switches flip and the site
   reopens. Supabase receives no writes during the window, so rolling back
   loses nothing. Supabase stays up, read-only, for 30 days before it is shut
   down.
7. **Infrastructure as code** in `infra/aws/` (CloudFormation; no extra
   tooling), so staging and production are built the same way.

## Connectivity

Vercel has no static egress IPs outside Enterprise Secure Compute, and RDS
Proxy is reachable only inside a VPC. So the instance is publicly reachable on
5432, with:

- TLS enforced (`rds.force_ssl = 1`);
- a least-privilege application role that owns no schema, with a separate
  migration role;
- long random credentials kept in Vercel environment variables and AWS
  Secrets Manager.

postgres.js keeps a small pool per function instance. Connection count is
watched in CloudWatch, and RDS Proxy or PgBouncer comes in only if it is
needed.

## As built (2026-11-04)

What was deployed differs from the plan above in three ways:

- **India copy through AWS Backup.** RDS cannot replicate automated
  backups from eu-west-2 to ap-south-1: `describe-source-regions` reports
  `SupportsDBInstanceAutomatedBackupsReplication = false` for that pair.
  Instead, a daily AWS Backup plan snapshots the database at 22:00 UTC and
  copies each recovery point to the `haat-db-india` vault in Mumbai.
  Copies are kept 35 days. RDS's own 14-day automated backups stay in
  London.
- **The private bucket uses SSE-S3**, not KMS. Both buckets block all
  public access, and the private one is read only through presigned URLs.
- **`haat_app` owns the database and the `public` schema** for now, as on
  Supabase, where the app connected as the owner. This deviates from the
  separate least-privilege runtime role planned under Connectivity. The
  split into a migration owner and a DML-only runtime role is a
  post-cutover follow-up.

Postgres on RDS is 17.11 (production was 17.6); pgvector is 0.8.2.

## Alternatives considered

- **Amazon Cognito.** It cannot import bcrypt hashes. All 148 password users
  would have to reset, or Supabase would stay alive for months behind a
  migration Lambda. Rejected.
- **Mumbai as primary.** Every UK buyer page would pay the India round trip.
  Rejected in favour of a London primary with an India backup copy.
- **Aurora Serverless v2.** More moving parts and cost for a 23 MB database.
  It can be revisited when load warrants it.
- **Zero-downtime logical replication.** Days of extra work and more failure
  modes for data that dumps in seconds. Rejected.
- **Moving hosting off Vercel as well.** Deferred. It would let the database
  be private, but it doubles the scope of this move.

## Consequences

- haat now owns auth security: sessions, email verification and
  brute-force limits. The in-memory rate limiter is not enough on
  serverless; auth limits move to a database-backed counter until Redis
  arrives.
- Supabase-only migration statements (grants to `anon` / `authenticated`)
  must not break new migrations on RDS. Those roles are created as `NOLOGIN`
  placeholders.
- The Google OAuth client gets the new callback URL. Supabase's custom domain
  (`auth.haatglobal.com`) and its add-on are retired with the project.
- `next.config.ts` image hosts gain the CloudFront domain.
