# Runbook — Supabase → AWS cutover (ADR-014)

| | |
|---|---|
| **Rehearsal** | Wednesday 4 Nov 2026, daytime, on a copy. Production keeps running on Supabase. |
| **Cutover window** | Thursday 5 Nov 2026, **01:00–02:00 IST** (Wed 4 Nov 19:30–20:30 UTC). |
| **Hard deadline** | The Supabase subscription expires within days and is not renewed. After cutover nothing may depend on Supabase. |
| **Design** | [ADR-014](../adr/ADR-014-supabase-to-aws.md). Infrastructure: [infra/aws/README.md](../../infra/aws/README.md). |
| **Tools** | `scripts/aws/migrate.ts` (this runbook), `scripts/aws/import-auth.ts` (accounts). Config: `.env.aws`, documented in `scripts/aws/env.example`. |

No `pg_dump` or `psql` is needed. Everything is `npx tsx` with the packages
already installed.

**What the tools guarantee.**

- The source (Supabase) is opened read-only, three ways over: a read-only
  session, `BEGIN … READ ONLY`, and a check that the transaction really is
  read-only.
- Every command that writes refuses to run when the target is a Supabase
  host, or the same server as the source. The tools also refuse `.env.local`
  (production's app config), except for the read-only self-test.
- `copy-db` copies inside one transaction on each side, with one snapshot of
  the source. It compares the row count and md5 of every table before it
  commits, so the target ends up an exact copy or stays unchanged.
- Every command ends with a `GO` / `NO-GO` line and exits `0` or `1`. After
  each step, check `$LASTEXITCODE` (it must be `0`) and the last line.

**Commands at a glance**

| Command | Writes to | What it does |
|---|---|---|
| `preflight` | nothing | Prints a GO/NO-GO table: both databases, TLS, S3 buckets, one object through the media domain, the Supabase Storage API |
| `prepare-target` | RDS (master) | Creates the `haat_app` role, the extensions, the `anon`/`authenticated`/`service_role` placeholder roles, and hands ownership to `haat_app`. Safe to re-run. |
| `schema` | RDS (`haat_app`) | Checks the migrations for Supabase-only statements, then applies all of them, then compares the migration journal with production's |
| `write-check` | nothing | `--save f`, then `--compare f`: proves Supabase stopped taking writes |
| `copy-db` | RDS | Empties the target tables, copies every public table (one line per table as it goes), checks counts and md5 per table and every foreign key, and sets the sequences. A step that stalls past its deadline closes both connections: the target rolls back and the command exits NO-GO |
| `verify-db` | nothing | Counts and md5 of every table, plus a schema and journal comparison. `--exclude-columns rewritten`, `--source-manifest f` |
| `copy-storage` | S3 | Copies every object in `storage.objects` to S3. Safe to re-run: objects already in S3 at the same size are skipped |
| `verify-storage` | nothing | Per bucket: object counts and bytes, and every object present at the same size |
| `rewrite-urls` | RDS | Swaps the 960 stored Supabase URLs for the media domain, scans every text column for anything left, and checks each key in S3 |

---

## 0. Once, before the rehearsal

### 0.1 Prerequisites

- [ ] AWS stacks deployed and verified: [infra/aws/README.md](../../infra/aws/README.md),
      steps 0–9. That means RDS is `available`, both buckets exist,
      CloudFront serves media, and the `haat-app-storage` access key has been
      created. `aws sts get-caller-identity --profile haat` works.
- [ ] `haat_app` password stored in Secrets Manager as `haat/db/haat_app`
      (README step 7). You do **not** need to run `bootstrap-db.sql` with
      psql: `prepare-target` does the same job.
- [ ] **The media host.** Section 0.3 writes the stack output
      `MediaPublicBaseUrl` into `.env.aws` as `MEDIA_PUBLIC_BASE_URL`. That
      is `https://media.haatglobal.com` when the stack runs with
      `useCustomDomain: true` (the 4 Nov deploy did), and the
      `https://dxxxx.cloudfront.net` address otherwise. With the custom
      domain, the Hostinger CNAME `media` → the CloudFront domain (README
      step 6) must exist: `Resolve-DnsName media.haatglobal.com` shows it.
      **Everywhere below, "the media host" means the host in
      `MEDIA_PUBLIC_BASE_URL` in `.env.aws`.** Never type the value by hand.
- [ ] **The backup of 2026-11-03 is complete.** Check it, don't assume it:
      ```powershell
      $b = 'E:\haat-backups\2026-11-03'
      $m = Get-Content "$b\db-manifest.json" -Raw | ConvertFrom-Json
      "tables $($m.tables.Count), errors $(@($m.errors).Count)"   # tables 94, errors 0
      $s = Get-Content "$b\storage-manifest.json" -Raw | ConvertFrom-Json
      "objects $($s.Count), bad $(@($s | Where-Object { $_.error -or -not $_.sizeMatches }).Count)"   # objects 1017, bad 0
      Get-Process node -ErrorAction SilentlyContinue   # no stale backup still running
      ```
      94 tables = 27 `auth`, 1 `drizzle`, 58 `public`, 8 `storage`
      (measured 2026-11-04; the first attempt hung and was re-run).
- [ ] Copy the script that wrote it into `E:\haat-backups\`, so the final
      backup (section C) reuses it:
      `Copy-Item C:\Users\ADMIN\AppData\Local\Temp\claude\e--Haat\7d3541de-9dfc-40e1-9260-fe5088eedbe2\scratchpad\scripts\backup-prod.cjs E:\haat-backups\`.
      It must be the fixed version, which copies each table on its own
      connection: `Select-String E:\haat-backups\backup-prod.cjs -Pattern copyOnSnapshot`
      finds a match.
- [ ] Repo on branch `feat/aws-migration`, and `npm install` has been run.

### 0.2 Session setup (every new PowerShell window)

```powershell
cd E:\Haat
$env:AWS_PAGER = ''
New-Item -ItemType Directory -Force E:\haat-cutover | Out-Null
function M { npx tsx scripts/aws/migrate.ts @args --env .env.aws }
function Get-Output($Region, $Stack, $Key) {
  aws cloudformation describe-stacks --profile haat --region $Region --stack-name $Stack `
    --query "Stacks[0].Outputs[?OutputKey=='$Key'].OutputValue" --output text
}
```

### 0.3 `.env.aws`

Do this once:

```powershell
Copy-Item scripts\aws\env.example .env.aws
notepad .env.aws
```

In Notepad, fill in two values from `.env.local`: `SOURCE_DATABASE_URL`
(the value of `DIRECT_URL`) and `SUPABASE_SERVICE_ROLE_KEY`. Save.

Then run this, which writes all the AWS values. **Run it again at the start of
every session**, because the RDS master password rotates every 7 days. It
prints no secrets.

```powershell
$endpoint  = Get-Output eu-west-2 haat-main DatabaseEndpoint
$secretArn = Get-Output eu-west-2 haat-main DatabaseMasterSecretArn
$master = aws secretsmanager get-secret-value --profile haat --region eu-west-2 `
  --secret-id $secretArn --query SecretString --output text | ConvertFrom-Json
$appPw = aws secretsmanager get-secret-value --profile haat --region eu-west-2 `
  --secret-id haat/db/haat_app --query SecretString --output text
$set = [ordered]@{
  TARGET_ADMIN_DATABASE_URL = "postgresql://$($master.username):$([uri]::EscapeDataString($master.password))@${endpoint}:5432/haat?sslmode=require"
  TARGET_DATABASE_URL       = "postgresql://haat_app:$appPw@${endpoint}:5432/haat?sslmode=require"
  S3_REGION                 = Get-Output eu-west-2 haat-main S3Region
  S3_PUBLIC_BUCKET          = Get-Output eu-west-2 haat-main MediaBucketName
  S3_PRIVATE_BUCKET         = Get-Output eu-west-2 haat-main PrivateBucketName
  MEDIA_PUBLIC_BASE_URL     = Get-Output eu-west-2 haat-main MediaPublicBaseUrl
}
$lines = @(Get-Content .env.aws | Where-Object { $_ -notmatch "^($($set.Keys -join '|'))=" })
$lines += @($set.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" })
$lines | Set-Content -Encoding ascii .env.aws
Remove-Variable master, appPw, set, lines
aws secretsmanager describe-secret --profile haat --region eu-west-2 --secret-id $secretArn --query NextRotationDate
```

The last line prints when the master password next rotates. If that falls
inside the cutover window, re-run this block straight after the rotation.

Then print the media host (not a secret). This exact value goes into Vercel
later; copy it from here, never from this runbook:

```powershell
Select-String -Path .env.aws -Pattern '^MEDIA_PUBLIC_BASE_URL='
```

---

## A. Rehearsal (Wednesday, daytime): about 2 hours

Production stays live and keeps changing throughout. So the rehearsal checks
the target against the **manifest** that `copy-db` writes: the source's
digests, taken in the same snapshot the copy read.

Keep every log: `| Tee-Object E:\haat-cutover\<name>.txt`.

| # | Step | Command | Expected (GO) | Time |
|---|---|---|---|---|
| A1 | Self-test of the verifier (read-only, production) | `npx tsx scripts/aws/migrate.ts verify-db --self-test --env .env.local` | `58/58 tables equal (target shares the source's snapshot)`, schema `No differences`, journal `identical (65 rows)`, `local drizzle/ files: all 65 source migrations present with identical hashes (66 files)`, `GO` | 10 s (measured 2026-11-03: 6.6 s) |
| A2 | Preflight | `M preflight \| Tee-Object E:\haat-cutover\a2-preflight.txt` | GO: `env file`, `source/target guard`, `source database` (Postgres 17.6, UTF8, read-only), both S3 buckets. The `target admin` line must show `TLS on`. **Expected NO-GO until A3–A8 have run:** `target admin` (vector and haat_app not created yet), `target app role` (the role does not exist yet) and `media domain` (nothing copied yet). | 1 min |
| A3 | Prepare RDS | `M prepare-target \| Tee-Object E:\haat-cutover\a3-prepare.txt` | Summary table. `vector` 0.8.x in public, `pgcrypto` and `uuid-ossp` in extensions, three placeholder roles, owners `haat_app`, `login as haat_app: works`. **Write down the `session_replication_role` line**: `permitted` means fast mode; `refused` means copy-db will use the FK-order fallback. | 1 min |
| A4 | Schema | `M schema \| Tee-Object E:\haat-cutover\a4-schema.txt` | `66 migrations scanned: 17 handled, 0 to review, 0 would fail` · `Every migration the source has applied exists locally with the same hash.` · `applied 66 migration(s)` · `extra on target: 0065_auth_tables … pending` · `GO: identical for every source row; 1 newer local migration(s) applied on the target only.` | 2 min |
| A5 | Copy the database | `M copy-db --manifest E:\haat-cutover\rehearsal-manifest.json \| Tee-Object E:\haat-cutover\a5-copy-db.txt` | One `[n/58] <table>: … equal` line per table as it goes, then the row table (58 tables, every row `equal`), `foreign keys checked`, `sequences set`, `GO: every table's row count and md5 match the source snapshot.`, `manifest written` | 2–5 min |
| A6 | Verify against the manifest | `M verify-db --source-manifest E:\haat-cutover\rehearsal-manifest.json \| Tee-Object E:\haat-cutover\a6-verify.txt` | `58/58 tables equal`. Schema: `0 error(s)`. Notes are expected: the `auth_*` tables exist only on the target, RLS flags differ (RDS has no public API), and the Supabase-only extensions are absent. Journal: `extra on target: 0065_auth_tables (pending on the source)`. `GO`. | 1 min |
| A7 | Import accounts | `npx tsx scripts/aws/import-auth.ts --env .env.aws \| Tee-Object E:\haat-cutover\a7-auth.txt` | Follow that script's own report. On 2026-11-03 production had 192 auth users, 148 with passwords and 49 Google identities. | 1–2 min |
| A8 | Copy files (from the backup) | `M copy-storage --from-backup E:\haat-backups\2026-11-03 \| Tee-Object E:\haat-cutover\a8-storage.txt`. If the 0.1 backup check did not pass, leave out `--from-backup E:\haat-backups\2026-11-03`: everything is then downloaded from Supabase (slower, same result). | Every bucket: `Failed 0`. Most objects come from `Backup`; anything changed since 3 Nov is downloaded. `GO: copy-storage finished.` (about 1,017 objects, about 255 MB) | 5–15 min |
| A9 | Verify files | `M verify-storage \| Tee-Object E:\haat-cutover\a9-verify-storage.txt` | Every bucket `equal`, with `Missing 0` and `Size diff 0`. `GO: every source object is in S3 with the same size.` | 1 min |
| A10 | Rewrite URLs: dry run | `M rewrite-urls --dry-run \| Tee-Object E:\haat-cutover\a10-rewrite-dry.txt` | Column table, roughly: `product_media.url` 945, `hero_slides.media_url` 5, `hero_slides.mobile_media_url` 1, `recognition_logos.href` 1, `order_items.photo_url_snapshot` 8 (numbers grow with new uploads). `Supabase references left in public: None.` `0 missing`. `GO … (dry run)`. | 1 min |
| A11 | Rewrite URLs | `M rewrite-urls \| Tee-Object E:\haat-cutover\a11-rewrite.txt` | Same counts, `committed`, `GO` | 1 min |
| A12 | Verify, rewritten columns excluded | `M verify-db --source-manifest E:\haat-cutover\rehearsal-manifest.json --exclude-columns rewritten \| Tee-Object E:\haat-cutover\a12-verify.txt` | `58/58 tables equal`. The four tables with URL columns show `(without …)`. `GO`. | 1 min |
| A13 | Preflight again | `M preflight` | Every line GO. `media domain` shows `-> 200`. `S3 not public` shows `-> 403`. | 1 min |

If `import-auth` changes rows in public tables, A12 flags those tables. Its
own report must list the same changes; any other mismatch is a NO-GO.

**Gate after every step:** `$LASTEXITCODE` is `0` and the last line says
`GO`. On a NO-GO, fix the cause and re-run that step. Every step is safe to
re-run. A re-run of `copy-db` needs `--yes`, because the target already holds
rows.

### A14. Smoke test the app on the copy (Preview deployment)

**Order matters.** The shared Preview `DATABASE_URL` is production
Supabase. A preview built before the branch-scoped variables exist runs
against production. So: variables first, push second, check third.

1. Work out the branch URL before any deploy. It is predictable:
   `https://haatglobal-k64d-git-feat-aws-migration-<team-slug>.vercel.app`,
   with `<team-slug>` taken from any existing preview URL of this project.
2. Vercel → project **haatglobal-k64d** → Settings → Environment Variables.
   Add each of these scoped to **Preview** and branch `feat/aws-migration`
   only, `DATABASE_URL` and `DIRECT_URL` first:
   - `DATABASE_URL` and `DIRECT_URL`: the `TARGET_DATABASE_URL` from `.env.aws`;
   - `STORAGE_PROVIDER=s3`, `AUTH_PROVIDER=haat`;
   - every variable of the [pre-window list](#before-the-window-afternoonevening-of-wednesday)
     (S3, media host, Google, `BETTER_AUTH_SECRET`, `ORDER_LINK_SECRET`,
     `MAINTENANCE_BYPASS_TOKEN`);
   - `NEXT_PUBLIC_APP_URL`: the branch URL from step 1.

   Do **not** delete the four Supabase variables for Preview: they are
   shared with every other preview. With `AUTH_PROVIDER=haat` and
   `STORAGE_PROVIDER=s3` this branch does not read them.
3. Google Cloud → APIs & Services → Credentials → the OAuth client. Add the
   redirect URI `<branch URL>/api/auth/callback/google`.
4. Push the branch with exactly this command (its upstream is `origin/main`,
   so a bare `git push` fails and git suggests a push to `main`, which would
   deploy this branch to production):
   ```powershell
   git push -u origin feat/aws-migration
   ```
   Note how long the build takes (Deployments → the new preview →
   Building → Ready). That number sets the cutover timings (A15).
5. **Prove the preview reads RDS before anything writes.** Open a product
   page on the preview: DevTools → Network shows the photos coming from the
   media host. Only the RDS copy has rewritten URLs, so this proves the
   database. If photos come from `supabase.co`, **stop**: the preview is on
   production. Delete that deployment and check step 2.
6. Run the [smoke checklist](#smoke-checklist) against the preview URL.
7. Anything you create here (test orders, sign-ups) lands in the copy. The
   cutover run replaces it (`--yes --reset-target-only`). Test uploads stay
   in the S3 buckets; `verify-storage` counts them under `Extra`, which is
   harmless.

### A15. Timed dress rehearsal

Run B3–B7a of the cutover against the target exactly as written, but with
no maintenance mode (production stays live), and time each step. Use
`--manifest E:\haat-cutover\dress-manifest.json` for copy-db, and verify
against that manifest instead of the live source. Then run the
`write-check` pair once, so you know what its output looks like.

**GO for tonight when:**
- A1–A16 are all GO;
- B3–B7a took **15 minutes or less** in total (the schedule gives them
  01:05–01:20);
- the preview build in A14 took **10 minutes or less** (the schedule
  allows one build at B1, B8 and B11 each);
- the smoke checklist passed on the preview.

If a time is longer, either make up the difference by starting B1 that
much earlier, or move the cutover to another night. Do not squeeze the
smoke test.

### A16. Rehearse maintenance mode

On the preview, as in [B1](#b1-maintenance-on-0045-15-min-mostly-the-build):
1. Set `MAINTENANCE_MODE=1` (Preview, branch `feat/aws-migration`) and
   redeploy the preview.
2. A phone on mobile data gets the "Back shortly" page (HTTP 503) at the
   branch URL. `<branch URL>/api/v1/health` answers with `"maintenance":true`.
3. On the laptop, open `<branch URL>/?maintenance_bypass=<token>` once. The
   site then loads normally in that browser. Sign in with a password and
   with Google: both work through the bypass.
4. Set `MAINTENANCE_MODE=0` and redeploy. The phone loads the site again.

### A17. Unplug the preview from RDS (before the window)

After B8, the RDS database and the S3 buckets **are production**. A preview
that still points at them would write to production during the window and
afterwards. A deployment keeps the variables it was built with, so delete
the deployments as well as the variables:

1. Settings → Environment Variables: delete every variable scoped to
   Preview + branch `feat/aws-migration` (all of those added in A14 and A16).
2. Deployments → filter by branch `feat/aws-migration` → delete every
   preview deployment of it.
3. Google OAuth client: remove the preview redirect URI.

T3 at T-30 checks this again.

---

## B. Cutover: Thursday 5 Nov, 01:00–02:00 IST

**Roles:** one operator at the keyboard, with one person to confirm each
gate if possible.

**Schedule.** Three production builds happen in the window: maintenance on
(B1), the switch (B8) and maintenance off (B11). The times below assume a
build of 10 minutes or less and B3–B7a in 15 minutes, both measured in the
rehearsal (A14, A15).

| Time (IST) | Step |
|---|---|
| 00:30 | T-30 checks |
| 00:45 | B1 maintenance-on build starts; the site is held from about 00:55 |
| 01:00 | B2 quiet check |
| 01:05 | B3 copy-db → B4 verify → B5 accounts → B6 files → B7 URLs → B7a accounts again |
| 01:20 | B8 switch build starts |
| 01:32 | B9/B10 smoke test through the bypass |
| 01:45 | B11 maintenance-off build starts; the site reopens about 01:55 |

**Rollback deadline:** if B10 is not passing by **01:50**, roll back
([R1](#r1-before-reopening)). Rolling back before reopening loses no data.

### Before the window (afternoon/evening of Wednesday)

- [ ] **The code is live first.** `feat/aws-migration` is merged and
      deployed to production with the switches still on Supabase
      (`AUTH_PROVIDER=supabase`, `STORAGE_PROVIDER=supabase`), and smoke
      tested. It carries the maintenance switch (`proxy.ts`,
      `lib/maintenance`) and the media host in `next.config.ts`.
- [ ] Google OAuth client: redirect URI `https://haatglobal.com/api/auth/callback/google`
      added (keep the Supabase one until Supabase expires).
- [ ] Generate two secrets and keep them in your password manager:
      - `BETTER_AUTH_SECRET`:
        `$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b) | Set-Clipboard`
      - `MAINTENANCE_BYPASS_TOKEN` (64 hex characters):
        `$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); (($b | ForEach-Object { $_.ToString('x2') }) -join '') | Set-Clipboard`
- [ ] **Set the variables that change nothing yet**, in Vercel → Settings →
      Environment Variables, scope **Production**. While
      `AUTH_PROVIDER=supabase` and `STORAGE_PROVIDER=supabase` the app does
      not read them (the S3 values only under `STORAGE_PROVIDER=s3`, the
      Better Auth and Google values only under `AUTH_PROVIDER=haat`, the
      bypass token only under `MAINTENANCE_MODE=1`), and `ORDER_LINK_SECRET`
      below equals the value the app derives today. This takes them out of
      the window:

      | Variable | Value |
      |---|---|
      | `S3_REGION` | `eu-west-2` |
      | `S3_PUBLIC_BUCKET` | stack output `MediaBucketName` (the line in `.env.aws`) |
      | `S3_PRIVATE_BUCKET` | stack output `PrivateBucketName` (the line in `.env.aws`) |
      | `MEDIA_PUBLIC_BASE_URL` | exactly the `MEDIA_PUBLIC_BASE_URL` line of `.env.aws` (0.3 prints it). No trailing slash. |
      | `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | the `haat-app-storage` key (infra README step 8), secret marked Sensitive |
      | `BETTER_AUTH_SECRET` | the generated value (≥32 characters), Sensitive |
      | `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | the Google OAuth client |
      | `ORDER_LINK_SECRET` | `haat-order-link:<the current SUPABASE_SERVICE_ROLE_KEY>`, so order links already emailed keep working |
      | `MAINTENANCE_BYPASS_TOKEN` | the generated token, Sensitive |

      Then Deployments → Current → ⋯ → Redeploy, and smoke-check items 1,
      3 and 6 of the [checklist](#smoke-checklist): the site must behave
      exactly as before (images still from Supabase).
- [ ] The current production values of every variable in B8 saved
      somewhere safe. They are the rollback values; most are in `.env.local`.
- [ ] The current **Function Region** written down (Settings → Functions).
      It is the rollback value for B8's region change.
- [ ] Note the current production deployment in Vercel → Deployments (the
      one marked **Current**, built by the redeploy above). That is the
      instant-rollback target.
- [ ] [A17](#a17-unplug-the-preview-from-rds-before-the-window) done: no
      preview points at RDS.

### T-30 min (00:30)

| Step | Command / action | GO when |
|---|---|---|
| T1 | New window: [0.2](#02-session-setup-every-new-powershell-window), then [0.3](#03-envaws) (refreshes the master password) | `.env.aws` rewritten, no errors |
| T2 | `M preflight \| Tee-Object E:\haat-cutover\b0-preflight.txt` | `OVERALL: GO`, every line GO |
| T3 | Vercel → Settings → Environment Variables, filter **Preview**; then Deployments, filter branch `feat/aws-migration` | No Preview value contains `rds.amazonaws.com`, and no deployment of that branch is left |

### B1. Maintenance on (00:45): 15 min, mostly the build

The app has a maintenance switch (`proxy.ts`, `lib/maintenance`). While it
is on, every page answers with a "Back shortly" page and every API call,
webhook and cron with a JSON 503 (`Retry-After: 1800`). Only
`GET /api/v1/health` still answers, with `"maintenance": true`.

1. Vercel → Settings → Environment Variables, scope **Production**: set
   `MAINTENANCE_MODE` = `1`. (`MAINTENANCE_BYPASS_TOKEN` is already set.)
2. Deployments → Current → ⋯ → **Redeploy**. The switch takes effect only
   when this build is live.
3. When it is Current, on the laptop open
   `https://haatglobal.com/?maintenance_bypass=<token>` once. That browser
   gets a cookie for 12 hours, which survives the later redeploys as long
   as the token stays the same. Use this browser for everything below.

**GO when:** a phone on mobile data gets the "Back shortly" page at
`https://haatglobal.com`, `https://haatglobal.com/api/v1/health` shows
`"maintenance":true`, and the laptop browser loads the site normally.

If the build fails or the phone still loads the site at 01:00, do not
start B2. Either stop for tonight (Supabase is untouched), or use the
fallback below if A16 tried it.

**Fallback, Vercel Firewall (no rebuild).** Find your public IPs
(`Invoke-RestMethod https://api.ipify.org`, and
`Invoke-RestMethod https://api64.ipify.org` for IPv6). Vercel → project →
**Firewall** → new rule "cutover maintenance": IP address *is not* any of
your IPs → **Deny**. Save, then **Publish**. Your IPs are the bypass, so use
one stable connection for the whole window, and unpublish the rule at B11.

Payment webhooks that arrive during the window get a 503. Razorpay and
PayPal retry failed webhooks for hours to days, so those deliveries arrive
after reopening and reach the new database. The daily cron runs at 09:00
IST, outside the window.

### B2. Confirm Supabase is quiet (01:00): 5 min

```powershell
M write-check --save E:\haat-cutover\quiet.json
# wait 3 minutes
M write-check --compare E:\haat-cutover\quiet.json | Tee-Object E:\haat-cutover\b2-quiet.txt
```

**GO when:** `GO: nothing changed. The source is quiet.`

On a NO-GO, statistics counters can lag a few seconds, so run `--compare`
once more. Changes limited to `auth.users … max(updated_at)` are
acceptable: the maintenance switch does not cover Supabase's own host
(`auth.haatglobal.com`), so email-confirmation links and sign-ins that
started before the window still reach it. B7a imports accounts again to
pick those up. Any change to a `public.*`, `writes.*` or `storage.objects`
row, or to the `auth.users` count, means something still writes. Find it
before going on. A preview deployment of another branch is a suspect: the
shared Preview `DATABASE_URL` is Supabase, and the switch covers only
production.

### B3. Copy the database (01:05): about 5 min

```powershell
M copy-db --yes --reset-target-only --manifest E:\haat-cutover\cutover-manifest.json | Tee-Object E:\haat-cutover\b3-copy-db.txt
```

`--reset-target-only` also empties the `auth_*` tables, removing the test
accounts and sessions from the rehearsal before `import-auth` runs.

**GO when:** every table shows `equal`, and the output ends
`GO: every table's row count and md5 match the source snapshot.`

It prints one `[n/58]` line per table as it goes. If no new line appears
for several minutes, wait: each table has a 15-minute deadline, after which
copy-db closes both connections, the target rolls back, and it exits
NO-GO naming the table. Re-run the same command once. If it fails the same
way again, roll back ([R1](#r1-before-reopening)).

### B4. Verify, full (01:10): 1 min

```powershell
M verify-db | Tee-Object E:\haat-cutover\b4-verify.txt
```

This compares against the **live** source, which is frozen now.

**GO when:** `58/58 tables equal`, schema `0 error(s)` (the notes are the
same as in A6), and the last line is `GO`.

### B5. Import accounts (01:11): 2 min

```powershell
npx tsx scripts/aws/import-auth.ts --env .env.aws | Tee-Object E:\haat-cutover\b5-auth.txt
```

**GO when:** that script reports success, with numbers matching what it
reported in the rehearsal (plus any accounts created since).

### B6. Files: delta and verify (01:13): 3 min

```powershell
M copy-storage | Tee-Object E:\haat-cutover\b6-storage.txt
M verify-storage | Tee-Object E:\haat-cutover\b6-verify-storage.txt
```

The copy skips everything from the rehearsal. It uploads only objects that
are new or changed since then, downloaded from Supabase with the service key.

**GO when:** `Failed 0` in every bucket. Then every bucket `equal`, with
`Missing 0` and `Size diff 0`. `Extra` above 0 is harmless: those are files
deleted on Supabase since the rehearsal, and the A14 test uploads.

### B7. Rewrite URLs, then verify (01:16): 2 min

```powershell
M rewrite-urls | Tee-Object E:\haat-cutover\b7-rewrite.txt
M verify-db --exclude-columns rewritten | Tee-Object E:\haat-cutover\b7-verify.txt
```

**GO when:** the rewrite counts look like A11's. `Supabase references left
in public: None.` and `0 missing`. Then `58/58 tables equal`, with `GO` on
both commands. The only exception is a table that import-auth reported
changing in B5, as in A12.

### B7a. Import accounts again (01:18): 2 min

Accounts confirmed or updated on Supabase since B5 (see B2) would otherwise
be lost. The import is re-runnable: rows already equal are left alone, and
it writes only `auth_users` and `auth_accounts`.

```powershell
npx tsx scripts/aws/import-auth.ts --env .env.aws | Tee-Object E:\haat-cutover\b7a-auth.txt
```

**GO when:** the same success report as B5.

### B8. Switch Vercel to AWS (01:20): 12 min, mostly the build

Vercel → **haatglobal-k64d** → Settings → Environment Variables, scope
**Production**. Only these change; everything else was set before the
window:

| Variable | New value | Rollback value |
|---|---|---|
| `DATABASE_URL` | the `TARGET_DATABASE_URL` from `.env.aws` (`haat_app@…rds.amazonaws.com:5432/haat?sslmode=require`) | Supabase URL (`.env.local`) |
| `DIRECT_URL` | same as `DATABASE_URL` | Supabase URL |
| `STORAGE_PROVIDER` | `s3` | `supabase` |
| `AUTH_PROVIDER` | `haat` | `supabase` |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_API_URL` | **delete** (values saved beforehand). The smoke test then proves nothing still needs Supabase. | restore |
| `MAINTENANCE_MODE` | stays `1` until B11 | `0` |
| `NEXT_PUBLIC_APP_URL` | unchanged. It must be the origin in the Google redirect URI (`https://haatglobal.com`). | — |

Then:

1. Settings → Functions → **Function Region**: **London, `lhr1`**
   (rollback value: the region written down before the window).
2. Deployments → Current → ⋯ → **Redeploy**. Environment variables and the
   region apply only to new deployments.

**GO when:** the build succeeds and the new deployment is Current. If the
build fails on env validation, read the message, fix the variable, and
redeploy. If it is not fixed by 01:50, roll back ([R1](#r1-before-reopening)).

### B9 / B10. Smoke test through the bypass (01:32): 10 min

Run the [smoke checklist](#smoke-checklist) on `https://haatglobal.com` in
the laptop browser that holds the bypass cookie (B1), with Vercel → Logs
open in another tab. If the maintenance page appears, open
`https://haatglobal.com/?maintenance_bypass=<token>` again.

**GO when:** every item passes, and the logs show no 5xx and no `supabase`.

### B11. Maintenance off (01:45)

Set `MAINTENANCE_MODE` = `0` (Production), then Deployments → Current → ⋯ →
**Redeploy**. The site reopens when that build is Current. (With the
Firewall fallback: unpublish the rule instead; no rebuild.)

**GO when:** a phone on mobile data loads the home page, its images come
from the media host, and `https://haatglobal.com/api/v1/health` shows
`"maintenance":false`.

### B12. After reopening (01:55–02:30)

- [ ] `M preflight`: still all GO.
- [ ] The home page names no Supabase dependency:
      `(Invoke-WebRequest https://haatglobal.com -UseBasicParsing).Content -match '\.supabase\.co\b|auth\.haatglobal\.com/(storage|auth)'`
      returns `False`. (A plain `-match 'supabase'` is not a test: the home
      page renders recognition-logo links, and one links to `supabase.com`,
      which the URL rewrite rightly leaves alone; see
      `scripts/aws/lib/url-rewrite.ts`.)
- [ ] Vercel logs for 30 minutes: no 5xx bursts, no auth errors.
- [ ] RDS (CloudWatch): `DatabaseConnections` well under `max_connections`,
      CPU normal.
- [ ] Restore point:
      `aws rds create-db-snapshot --profile haat --region eu-west-2 --db-instance-identifier haat-db --db-snapshot-identifier haat-db-post-cutover-20261105`
- [ ] Morning: the 09:00 IST daily cron succeeded, the first orders and
      payments look right, and Resend shows emails delivered. Webhooks
      refused during the window were redelivered (provider dashboards).
- [ ] Later: remove `https://*.vercel.app` from the S3 CORS origins
      (infra README "Operating notes").

---

## Smoke checklist

Do all of this signed in as real accounts you control. Never pay.

| # | Check | Pass when |
|---|---|---|
| 1 | Home page | It loads. Hero and product images load. DevTools → Network shows images from the media host (the `MEDIA_PUBLIC_BASE_URL` host in `.env.aws`) and nothing from `supabase.co`. |
| 2 | A product page | Gallery images load; price shows |
| 3 | **Password login** with an existing account | Signed in, and the account page shows the right name and orders |
| 4 | **Google login** with an existing Google-linked account | It returns from Google signed in to the **same** account, not a new empty one |
| 5 | **Magic link** | The email arrives (Resend), and the link signs you in |
| 6 | **Admin dashboard** `/admin` (as admin) | It loads with real numbers |
| 7 | **Seller photo upload** (seller dashboard → a listing → add a photo) | The upload completes, the photo shows, and its URL is on the media host |
| 8 | **KYC document as admin** (admin → a seller → KYC document) | The document opens, through a short-lived link to the private bucket |
| 9 | **Checkout up to payment** (add to cart → checkout → address) | The payment page renders with the right total. **Stop there.** |
| 10 | Logs | Vercel → Logs: no 5xx, and no message mentioning Supabase |

Delete test items (the photo from #7, the cart) afterwards.

---

## Rollback

### R1. Before reopening

Any time until B11. **No data loss.** Supabase took no writes during the
window (B2 proved it), and nothing was ever written to it.

1. Vercel → Deployments → the deployment you noted as Current before the
   window → ⋯ → **Promote to Production** (Instant Rollback). It runs with
   the env it was built with: Supabase, maintenance off. So this also
   reopens the site, in about 1 minute. (With the Firewall fallback, also
   unpublish the rule.)
2. Settings → Environment Variables, Production: restore the rollback
   values from B8 (`DATABASE_URL`, `DIRECT_URL`, `STORAGE_PROVIDER=supabase`,
   `AUTH_PROVIDER=supabase`, the four Supabase variables) and set
   `MAINTENANCE_MODE` = `0`. Otherwise the next deploy would pick up AWS
   again, or ship with the site held.
3. Settings → Functions → Function Region: back to the value written down
   before the window.
4. Smoke-check items 1, 3 and 6 on the old stack.
5. After an Instant Rollback, Vercel can stop promoting new production
   deployments by itself. Check the Deployments page: when the next fix is
   ready, use **Undo Rollback** or promote that deployment by hand, and
   confirm it became Current.
6. Leave RDS and S3 as they are. The next attempt starts again at B1;
   `copy-db --yes --reset-target-only` overwrites everything.

### R2. After reopening

From B11 on, new orders, sign-ups and uploads exist **only** on RDS and S3.
Rolling back would lose them, unless someone re-enters them on Supabase by
hand:

- rows created or updated after the cutover (`created_at`/`updated_at` later
  than the B3 snapshot time) in orders, order_items, payments, users and
  the other tables;
- new objects in S3 (copied back with the AWS console or CLI);
- accounts created after the cutover, which do not exist in Supabase Auth.
  Those people would have to sign up again.

These tools do **not** copy data from RDS back to Supabase. They refuse a
Supabase target by design. **Policy: after reopening, fix forward.** A
rollback is considered only within the first hours, by the founder, with the
reconciliation above. It is impossible once the Supabase subscription has
expired.

---

## C. Supabase until it expires

- **Leave the project untouched.** Don't pause, delete, reconfigure or rotate
  keys, and keep the `auth.haatglobal.com` CNAME. It is the rollback path
  until the subscription ends.
- **Final read-only backup** on the day after cutover, well before expiry:
  run the same backup as on 2026-11-03 into `E:\haat-backups\<date>-final`
  (`node E:\haat-backups\backup-prod.cjs E:\Haat E:\haat-backups\<date>-final`;
  it only reads, using `.env.local`). Run it in your own PowerShell window
  and let it finish (the 4 Nov run took under 3 minutes). Then run the
  checks of [0.1](#01-prerequisites) on the new folder: tables 94 and
  errors 0, objects at least 1017 and bad 0, and `SUMMARY.txt` present. If
  it stalls (no new output for 5 minutes), stop it and run it again:
  `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object CommandLine -match 'backup-prod' | ForEach-Object { Stop-Process -Id $_.ProcessId }`.
  Keep the `copy-db` manifests in `E:\haat-cutover` with it.
- **After expiry:** remove the `auth.haatglobal.com` CNAME at Hostinger.
  Remove the Supabase redirect URI from the Google OAuth client. Remove the
  Supabase values from `.env.local` and from Vercel Preview/Development.
  Also remove the Supabase host from `next.config.ts` images.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `Refusing: … is a Supabase host` / `same server` | `.env.aws` has the source URL in a `TARGET_*` key. Re-run [0.3](#03-envaws). |
| `password authentication failed for user "haat_admin"` | The master password rotated. Re-run [0.3](#03-envaws). |
| `prepare-target`: `session_replication_role refused` | `copy-db` loads in foreign-key order instead, and says `FALLBACK` in its output. Slower, equally verified. |
| `copy-db`: `The target already holds N rows` | Expected on a re-run. Add `--yes`. |
| `copy-db`: `Mismatch after copy, rolled back` | The target is unchanged. Re-run with `--verbose`. If it repeats on the same table, stop: NO-GO. |
| `copy-db`: `foreign key <name>: N orphan row(s)` | Rows on the source break a foreign key that the target has (schema drift: production lacks that constraint). Rolled back, target unchanged. NO-GO: decide with the founder whether to fix the rows on production or drop the constraint, then re-run. |
| `copy-db`: `copy of <table> did not finish within 900 s`, or `COPY <table> failed: COPY TO STDOUT did not finish within 600 s` | A step stalled; copy-db gave up on it and the target rolled back. Re-run once. If it repeats, NO-GO. |
| `schema`: `this checkout's migrations are not the ones production ran` | Wrong branch, or a migration file was edited after it was applied. Check out the branch production was migrated from. |
| `verify-db` against the live source shows mismatches during the rehearsal | Production kept writing. Use `--source-manifest`. |
| `copy-storage`: `download HTTP 400/404` for a few objects | `storage.objects` lists a file whose bytes are gone. Check it in the Supabase dashboard. If it is truly missing there, it was already broken on the live site. Record it and go on only if no `product_media` row uses it (rewrite-urls `missing` would show it). |
| `rewrite-urls`: `Supabase references left` | Read the column and sample it prints. A signed URL (`/object/sign/`) or a URL in some other column needs a decision. Do not reopen with Supabase references in live data. |
| `preflight`: `media domain -> 403/404` or a DNS error | Not copied yet, or the `media` CNAME at Hostinger is missing (README step 6). If DNS cannot be ready in time, use the CloudFront address: after every run of 0.3, set `MEDIA_PUBLIC_BASE_URL=https://<MediaDistributionDomainName>` in `.env.aws` (0.3 overwrites it), and put the same value in Vercel. |
