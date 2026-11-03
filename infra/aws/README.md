# haat on AWS - infrastructure runbook (ADR-014)

Everything haat needs on AWS for the move off Supabase, as CloudFormation.
Three stacks, because three regions are involved:

| Stack | Region | Template | What it creates |
| --- | --- | --- | --- |
| `haat-media-cert` | us-east-1 (N. Virginia) | `media-cert.yaml` | TLS certificate for `media.haatglobal.com`. CloudFront only accepts certificates from us-east-1. |
| `haat-replica` | ap-south-1 (Mumbai) | `replica.yaml` | Replica buckets for public media and private files, the KMS key (`alias/haat-rds-backup-replica`) that encrypts the database backups copied to India, and the backup vault `haat-db-india` for the [AWS Backup route](#backups-in-india). |
| `haat-main` | eu-west-2 (London) | `main.yaml` | VPC with two public subnets, RDS for PostgreSQL 17 (Multi-AZ, TLS-only, 14-day backups, a daily copy in Mumbai), S3 media + private buckets (replicated to Mumbai), CloudFront for media, IAM user `haat-app-storage`, and a monthly cost budget. |

Other files:

- `deploy.ps1` deploys all three in order. Use this.
- `params.example.json` is the template for `params.local.json`, which holds your settings and is gitignored.
- `bootstrap-db.sql` is the one-time database setup (step 7).

**Creating these stacks does not touch Supabase or the live site.** The app
keeps using Supabase until the environment switches are flipped at cutover
(`STORAGE_PROVIDER=s3`, new `DATABASE_URL`). The stacks do cost money from
the moment they exist; see the [cost estimate](#cost-estimate).

Rough timing: about 15 minutes of your work, plus 5-30 minutes of DNS waiting,
plus about 45 minutes of AWS building.

---

## 0. Before you start (once)

1. **AWS CLI v2 with the `haat` profile** (an IAM user with
   AdministratorAccess). Check:

   ```powershell
   aws sts get-caller-identity --profile haat
   ```

   It prints your 12-digit account id and the user's ARN.

2. **Open PowerShell in the repo**: `cd E:\Haat`. Every command below is
   Windows PowerShell and runs from there.

3. **psql 17** for step 7 (pg_dump 17 is needed at cutover too). Download
   the PostgreSQL 17 Windows installer from EDB
   (enterprisedb.com/downloads/postgres-postgresql-downloads). In the
   component list, tick **Command Line Tools only**. Then, in each new
   window:

   ```powershell
   $env:Path += ';C:\Program Files\PostgreSQL\17\bin'
   psql --version   # psql (PostgreSQL) 17.x
   ```

4. **Confirm the DNS really is at Hostinger.**

   ```powershell
   Resolve-DnsName -Type NS haatglobal.com
   ```

   Hostinger's nameservers are usually `ns1.dns-parking.com` and
   `ns2.dns-parking.com`. If you see others (for example `vercel-dns.com`),
   add the records in steps 2 and 6 there instead.

5. **Check that no CAA record blocks Amazon from issuing the certificate.**

   ```powershell
   (Invoke-RestMethod 'https://dns.google/resolve?name=haatglobal.com&type=CAA').Answer
   ```

   - **Nothing printed:** fine.
   - **Records printed, and none mentions `amazon.com`:** add one in
     Hostinger. Type `CAA`, Name `@`, Flag `0`, Tag `issue`, Value
     `amazon.com`.

6. **Brand-new AWS accounts only.** CloudFront may refuse with *"Your account
   must be verified before you can add new CloudFront resources"*. If so,
   open a free support case: Account and billing, "verify account for
   CloudFront". Then delete the rolled-back `haat-main` stack and re-run.

## 1. Settings

```powershell
Copy-Item infra\aws\params.example.json infra\aws\params.local.json
notepad infra\aws\params.local.json
```

| Field | Default | Meaning |
| --- | --- | --- |
| `awsProfile` | `haat` | AWS CLI profile to use. |
| `namePrefix` | `haat` | Prefix for every name: stacks `haat-*`, buckets, user `haat-app-storage`. |
| `dnsZone` | `haatglobal.com` | The domain managed at Hostinger. |
| `mediaDomainName` | `media.haatglobal.com` | Where public images and videos are served. |
| `useCustomDomain` | `true` | `false` launches media on the `dxxxx.cloudfront.net` address, with no certificate or DNS wait. You can switch to `true` later. |
| `corsAllowedOrigins` | haatglobal.com, www, `*.vercel.app` | Sites whose pages upload straight to the media bucket. Remove `*.vercel.app` after cutover. |
| `dbInstanceClass` | `db.t4g.small` | 2 vCPU (burstable), 2 GB RAM. |
| `dbEngineVersion` | `17.6` | Production is 17.6. The script checks that RDS still offers it, and lists the alternatives if not. |
| `dbMultiAZ` | `true` | Standby copy in a second data centre with automatic failover. `false` roughly halves the database cost. |
| `dbDeletionProtection` | `true` | Keep `true`. Set `false` only to tear down. |
| `dbPerformanceInsights` | `true` | Query-level monitoring, free at 7-day retention. |
| `indiaBackup` | `auto` | Daily database copy in Mumbai. `auto` uses RDS backup replication when RDS supports London to Mumbai, and an AWS Backup snapshot copy otherwise. `rds-replication` or `aws-backup` forces one route; `off` keeps no copy in India. See [Backups in India](#backups-in-india). An older file's `"backupReplication": false` means `off`. |
| `budgetEmail` | **required** | Gets cost alerts at 80% of budget (actual) and 100% (forecast). |
| `monthlyBudgetUsd` | `100` | Monthly spend the alerts measure. Credits are not subtracted, so you see the real burn rate. |

## 2-5. Deploy

### The easy way (recommended)

```powershell
powershell -ExecutionPolicy Bypass -File .\infra\aws\deploy.ps1
```

What it does, stopping at the first problem with the reason:

1. **Preflight.** Shows the AWS account. Checks that RDS in London offers your
   PostgreSQL version on your instance class with gp3 storage, Multi-AZ and
   Performance Insights (whichever you turned on). Checks that RDS lets the
   slow-query log leave out bind values; if not, slow-query logging is
   switched off. Picks the [India backup route](#backups-in-india). Then asks
   you to type `DEPLOY`.
2. **Certificate (us-east-1).** Requests it, then prints the CNAME to add
   (do step 2 below now) and waits for Amazon to see it.
3. **Replica stack (ap-south-1).** About 2 minutes.
4. **Main stack (eu-west-2).** About 30-45 minutes on the first run:
   CloudFront first, then the Multi-AZ database last of all. The first create
   runs with database deletion protection and the India copy off, so a
   failure part-way can roll back cleanly. Quick update passes then switch
   on protection, and then the India copy. If the India copy fails, only
   that update is rolled back; the database stays.
5. **Outputs.** Prints every stack output (names, ARNs, endpoints; no
   secrets) and the next steps.

It is safe to re-run at any time. Unchanged stacks are left alone, and a
certificate still waiting for DNS is picked up where it was left. If you get
tired of waiting for DNS, set `useCustomDomain` to `false` and re-run to
launch on the CloudFront address. See
[Media domain later](#media-domain-later).

### By hand (the same steps, if the script is not an option)

Set up the session once, so you can read stack outputs:

```powershell
$env:AWS_PAGER = ''
function Get-Output($Region, $Stack, $Key) {
  aws cloudformation describe-stacks --profile haat --region $Region --stack-name $Stack `
    --query "Stacks[0].Outputs[?OutputKey=='$Key'].OutputValue" --output text
}
```

Preflight: the PostgreSQL versions on offer; whether RDS can replicate
backups to Mumbai (`True` means use the key in step 4, anything else means
use the vault); and whether the slow-query log can leave out bind values
(`2` means `DBSlowQueryLog=redacted`, anything else means `off`):

```powershell
aws rds describe-db-engine-versions --profile haat --region eu-west-2 --engine postgres `
  --query "DBEngineVersions[?starts_with(EngineVersion, '17.')].EngineVersion" --output text
aws rds describe-source-regions --profile haat --region ap-south-1 --region-name eu-west-2 `
  --query "SourceRegions[0].SupportsDBInstanceAutomatedBackupsReplication" --output text
aws rds describe-engine-default-parameters --profile haat --region eu-west-2 --db-parameter-group-family postgres17 `
  --query "length(EngineDefaults.Parameters[?(ParameterName=='log_parameter_max_length' || ParameterName=='log_parameter_max_length_on_error') && IsModifiable])" --output text
```

**Certificate.** This command waits until the certificate is issued, which
cannot happen until you add the DNS record. So run it, then do step 2 in a
**second** PowerShell window:

```powershell
aws cloudformation deploy --profile haat --region us-east-1 `
  --stack-name haat-media-cert --template-file infra/aws/media-cert.yaml `
  --parameter-overrides MediaDomainName=media.haatglobal.com `
  --tags Project=haat ManagedBy=cloudformation --no-fail-on-empty-changeset
```

## 2. Hostinger: the certificate's validation record (a)

Read the record. The script prints it for you; by hand, run this in a second
window:

```powershell
$certArn = aws cloudformation describe-stack-resource --profile haat --region us-east-1 `
  --stack-name haat-media-cert --logical-resource-id MediaCertificate `
  --query StackResourceDetail.PhysicalResourceId --output text
# If $certArn is empty or "None", ask ACM directly:
#   $certArn = aws acm list-certificates --profile haat --region us-east-1 --certificate-statuses PENDING_VALIDATION `
#     --query "CertificateSummaryList[?DomainName=='media.haatglobal.com'].CertificateArn | [0]" --output text
aws acm describe-certificate --profile haat --region us-east-1 --certificate-arn $certArn `
  --query "Certificate.DomainValidationOptions[0].ResourceRecord"
```

It shows a `Name` like `_3f6c0e5a1b2c.media.haatglobal.com.` and a `Value`
like `_9a8b7c6d.xlfgrmvvlj.acm-validations.aws.` (yours will differ). The
same record also appears in the CloudFormation console: stack
`haat-media-cert`, **Events** tab, *"Content of DNS Record is: ..."*.

Add it in Hostinger:

1. Sign in at **hpanel.hostinger.com**.
2. Top menu **Domains**, then **Domain portfolio**. Click **Manage** next to
   `haatglobal.com`.
3. In the left sidebar, click **DNS / Nameservers**, then the **DNS records**
   tab.
4. In the **Manage DNS records** form at the top:
   - **Type:** `CNAME`
   - **Name:** the host part only, which is everything before
     `.haatglobal.com`. In the example: `_3f6c0e5a1b2c.media`
   - **Target** (labelled *Points to* on some screens): the value, **without
     the final dot**. In the example:
     `_9a8b7c6d.xlfgrmvvlj.acm-validations.aws`
   - **TTL:** `300` (or leave the default)
5. Click **Add Record**.

Hostinger appends `.haatglobal.com` to the Name itself. If you type the full
name, the record becomes `..._3f6c0e5a1b2c.media.haatglobal.com.haatglobal.com`
and validation never completes.

Check it (allow a few minutes):

```powershell
Resolve-DnsName -Type CNAME _3f6c0e5a1b2c.media.haatglobal.com -Server 8.8.8.8
```

The answer should show the `acm-validations.aws` target.

**Keep this record forever.** Amazon renews the certificate automatically
every year, but only while the record still resolves.

## 3. Wait for the certificate

The script waits by itself. By hand:

```powershell
aws acm wait certificate-validated --profile haat --region us-east-1 --certificate-arn $certArn
aws acm describe-certificate --profile haat --region us-east-1 --certificate-arn $certArn --query Certificate.Status
```

It usually takes 5-30 minutes after the record resolves. The status must say
`ISSUED`.

**Replica stack**, by hand:

```powershell
aws cloudformation deploy --profile haat --region ap-south-1 `
  --stack-name haat-replica --template-file infra/aws/replica.yaml `
  --capabilities CAPABILITY_NAMED_IAM --parameter-overrides NamePrefix=haat `
  --tags Project=haat ManagedBy=cloudformation --no-fail-on-empty-changeset
```

## 4. Main stack, by hand

Run the deploy command three times, changing one setting between runs. A
failure in the first create then never leaves a protected database behind,
and a failure in the India copy (run 3) rolls back only that update.

1. As shown: protection off, India copy off.
2. `$protect = 'true'`.
3. The India copy, by what the preflight said. If replication printed
   `True`, set `$backupKey = Get-Output ap-south-1 haat-replica BackupReplicaKmsKeyArn`.
   Otherwise set `$indiaVault = Get-Output ap-south-1 haat-replica IndiaBackupVaultArn`.
   Never set both.

Keep `$slowLog = 'redacted'` only if the parameter check printed `2`;
otherwise use `'off'`.

```powershell
$certArn        = Get-Output us-east-1  haat-media-cert MediaCertificateArn   # '' = launch on *.cloudfront.net
$replicaMedia   = Get-Output ap-south-1 haat-replica    ReplicaMediaBucketArn
$replicaPrivate = Get-Output ap-south-1 haat-replica    ReplicaPrivateBucketArn
$backupKey      = ''
$indiaVault     = ''
$protect        = 'false'
$slowLog        = 'redacted'

aws cloudformation deploy --profile haat --region eu-west-2 `
  --stack-name haat-main --template-file infra/aws/main.yaml `
  --capabilities CAPABILITY_NAMED_IAM --no-fail-on-empty-changeset `
  --tags Project=haat ManagedBy=cloudformation `
  --parameter-overrides NamePrefix=haat MediaDomainName=media.haatglobal.com `
    "MediaCertificateArn=$certArn" `
    "CorsAllowedOrigins=https://haatglobal.com,https://www.haatglobal.com,https://*.vercel.app" `
    "ReplicaMediaBucketArn=$replicaMedia" "ReplicaPrivateBucketArn=$replicaPrivate" `
    "BackupReplicaKmsKeyArn=$backupKey" BackupReplicaRegion=ap-south-1 "IndiaBackupVaultArn=$indiaVault" `
    DBInstanceClass=db.t4g.small DBEngineVersion=17.6 DBMultiAZ=true `
    "DBDeletionProtection=$protect" DBPerformanceInsights=true "DBSlowQueryLog=$slowLog" `
    "BudgetEmail=you@yourcompany.com" MonthlyBudgetUsd=100
```

## 5. Outputs

```powershell
aws cloudformation describe-stacks --profile haat --region eu-west-2 --stack-name haat-main `
  --query "Stacks[0].Outputs[].[OutputKey,OutputValue]" --output table
```

| Output | Used for |
| --- | --- |
| `DatabaseEndpoint`, `DatabasePort` | Connection string (step 7) |
| `DatabaseMasterSecretArn` | Master password in Secrets Manager (step 7) |
| `DatabaseUrlTemplate` | Shape of `DATABASE_URL` (no password in it) |
| `DailyIndiaBackupCopy` | `rds-replication`, `aws-backup` or `off` ([Backups in India](#backups-in-india)) |
| `S3Region` | `S3_REGION` |
| `MediaBucketName` | `S3_PUBLIC_BUCKET` |
| `PrivateBucketName` | `S3_PRIVATE_BUCKET` |
| `MediaDistributionDomainName` | Hostinger CNAME target (step 6) |
| `MediaDistributionId` | CloudFront console / cache invalidations |
| `MediaPublicBaseUrl` | `MEDIA_PUBLIC_BASE_URL` |
| `AppStorageUserName` | Access key (step 8) |

## 6. Hostinger: point media.haatglobal.com at CloudFront (b)

Do this once `haat-main` exists **and** was deployed with the certificate.

1. Get the target: `Get-Output eu-west-2 haat-main MediaDistributionDomainName`
   prints something like `d1abcdefghijk.cloudfront.net`.
2. In hPanel, open the **DNS records** page as in step 2. If the list already
   has an A, AAAA or CNAME record named `media`, delete it first: a CNAME
   cannot share its name with other records.
3. Add a record:
   - **Type:** `CNAME`
   - **Name:** `media` (host part only, as before)
   - **Target:** `d1abcdefghijk.cloudfront.net` (yours; no final dot)
   - **TTL:** `300`
4. Click **Add Record**, then check:

   ```powershell
   Resolve-DnsName -Type CNAME media.haatglobal.com -Server 8.8.8.8
   curl.exe -sI https://media.haatglobal.com/
   ```

   A `403` from `server: AmazonS3` with an `x-cache` header is correct here.
   TLS works, and the bucket refuses to list itself.

## 7. Database: master password, bootstrap, connection string

**The `haat_app` password.** It lives in Secrets Manager as
`haat/db/haat_app` (ADR-014). The first run creates it: 32 bytes from the
OS random generator, as hex, which needs no escaping inside a URL. Every
later run (rehearsal, cutover night, a retry) reads the stored one back, so
the database and the secret never disagree. Nothing is printed.

```powershell
$endpoint  = Get-Output eu-west-2 haat-main DatabaseEndpoint
$secretArn = Get-Output eu-west-2 haat-main DatabaseMasterSecretArn

$AppPw = aws secretsmanager get-secret-value --profile haat --region eu-west-2 `
  --secret-id haat/db/haat_app --query SecretString --output text 2>$null
if ($LASTEXITCODE -ne 0 -or -not $AppPw) {
  $bytes = New-Object byte[] 32
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $newPw = -join ($bytes | ForEach-Object { $_.ToString('x2') })
  aws secretsmanager create-secret --profile haat --region eu-west-2 --name haat/db/haat_app `
    --description "Password of the haat_app Postgres role (ADR-014)" --secret-string $newPw | Out-Null
  # Use it only once it is stored. A failed create (for example, the secret
  # exists but could not be read) leaves $AppPw empty, and step 7 stops.
  if ($LASTEXITCODE -eq 0) { $AppPw = $newPw } else { $AppPw = $null }
  Remove-Variable bytes, newPw
}
if (-not $AppPw) { Write-Host 'Could not read or store haat/db/haat_app. Fix that, then re-run this block.' -ForegroundColor Red }
```

**The bootstrap.** The cutover's `prepare-target` command does the same job
(`docs/runbooks/aws-cutover.md`), so this is needed only without it. RDS
keeps the master password in Secrets Manager and **rotates it every 7
days**, so it is fetched fresh each time, straight into this window's
environment, and never printed. psql runs only when `$AppPw` is set:

```powershell
if ($AppPw) {
  $master = aws secretsmanager get-secret-value --profile haat --region eu-west-2 `
    --secret-id $secretArn --query SecretString --output text | ConvertFrom-Json
  $env:PGPASSWORD = $master.password   # $master.username is haat_admin
  psql "host=$endpoint port=5432 dbname=haat user=$($master.username) sslmode=require" `
    -v app_password=$AppPw -f infra/aws/bootstrap-db.sql
  Remove-Item Env:PGPASSWORD
}
```

`bootstrap-db.sql` runs this, and is safe to run again:

```sql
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
```

**The connection string.** Build it in the same window and copy it to the
clipboard. Never print it:

```powershell
"postgresql://haat_app:$AppPw@$($endpoint):5432/haat?sslmode=require" | Set-Clipboard
```

It is the value of both `DATABASE_URL` and `DIRECT_URL`. There is no pooler on
RDS, so both use the direct 5432 connection.

`haat_app` owns the schema, so this credential can drop tables. ADR-014 asks
for a runtime role that owns nothing; that is not in place yet (see
[Design notes](#operating-notes)). Until it is, keep this URL to the
Production environment in Vercel, and to a single branch for the rehearsal.

- `sslmode=require`: postgres.js reads `sslmode` from the URL
  (`node_modules/postgres/src/index.js`), so the connection is encrypted. The
  server refuses unencrypted logins anyway (`rds.force_ssl=1`).
- `require` does not check the server's certificate chain. Checking it
  (`verify-full`) would mean shipping the RDS CA bundle, which is a later
  hardening step.
- To get the password back later:
  `aws secretsmanager get-secret-value --profile haat --region eu-west-2 --secret-id haat/db/haat_app --query SecretString --output text`

Check it works, and that unencrypted logins are refused:

```powershell
$env:PGPASSWORD = $AppPw
psql "host=$endpoint port=5432 dbname=haat user=haat_app sslmode=require" -c "select current_user, version(), (select extversion from pg_extension where extname = 'vector') as vector;"
psql "host=$endpoint port=5432 dbname=haat user=haat_app sslmode=disable" -c "select 1;"   # must FAIL (no encryption)
Remove-Item Env:PGPASSWORD
```

## 8. The app's S3 access key (haat-app-storage)

The stack creates the user and its least-privilege policy, but no key, so the
secret can never land in stack outputs or events. Create the key yourself:

```powershell
$key = aws iam create-access-key --profile haat --user-name haat-app-storage --output json | ConvertFrom-Json
$key.AccessKey.AccessKeyId                      # not secret: S3_ACCESS_KEY_ID
$key.AccessKey.SecretAccessKey | Set-Clipboard  # S3_SECRET_ACCESS_KEY: paste it into Vercel now
Remove-Variable key
```

In Vercel: project **haatglobal-k64d**, then **Settings**, then **Environment
Variables**, then **Add New**. Enter the key and value and tick the
environments. Turn on **Sensitive** for the secret. Amazon shows the secret
only once; if it is lost, create a new key and delete the old one:
`aws iam delete-access-key --profile haat --user-name haat-app-storage --access-key-id <old id>`.
A user can hold two keys, so rotation never needs downtime.

### Vercel environment, all together

Set these **at cutover**, per the runbook, on the **Production**
environment only.

Vercel scopes variables by environment and, for Preview, optionally by Git
branch. It cannot scope them to one deployment. Plain **Preview** would give
every preview of every branch, including dependency-update branches, the
database credential and the S3 key that can read and delete KYC files. So,
for the rehearsal:

1. Add each variable with only **Preview** ticked. In the branch field,
   enter the one rehearsal branch, `feat/aws-migration`.
2. After the rehearsal, delete these Preview values. Production values are
   set separately at cutover.

| Variable | Value |
| --- | --- |
| `STORAGE_PROVIDER` | `s3` |
| `S3_REGION` | `eu-west-2` (output `S3Region`) |
| `S3_PUBLIC_BUCKET` | output `MediaBucketName` |
| `S3_PRIVATE_BUCKET` | output `PrivateBucketName` |
| `MEDIA_PUBLIC_BASE_URL` | output `MediaPublicBaseUrl`, e.g. `https://media.haatglobal.com` (no trailing slash) |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | step 8 |
| `DATABASE_URL` / `DIRECT_URL` | step 7 |

`next.config.ts` must also allow the media host for `next/image` (ADR-014);
that is a code change, not part of these stacks.

## 9. Verify

```powershell
$media = Get-Output eu-west-2 haat-main MediaBucketName
$base  = Get-Output eu-west-2 haat-main MediaPublicBaseUrl

# Replication rules are in place (one rule to the Mumbai bucket).
aws s3api get-bucket-replication --profile haat --region eu-west-2 --bucket $media --query "ReplicationConfiguration.Rules[].[ID,Status,Destination.Bucket]" --output table

# A probe object, read through CloudFront.
Set-Content -Path "$env:TEMP\haat-probe.txt" -Value 'ok' -Encoding ascii
aws s3 cp "$env:TEMP\haat-probe.txt" "s3://$media/site-media/_probe.txt" --profile haat --region eu-west-2 --content-type text/plain
curl.exe -sI "$base/site-media/_probe.txt"
#   expect 200 and: x-content-type-options: nosniff
#                   content-security-policy: default-src 'none'; ... sandbox
#                   strict-transport-security: max-age=31536000
curl.exe -sI "https://$media.s3.eu-west-2.amazonaws.com/site-media/_probe.txt"
#   expect 403: the bucket itself is never public

# CloudFront serves only products/, site-media/, story/ and refund-evidence/.
aws s3 cp "$env:TEMP\haat-probe.txt" "s3://$media/kyc/_probe.txt" --profile haat --region eu-west-2 --content-type text/plain
curl.exe -sI "$base/kyc/_probe.txt"
#   expect 403
aws s3 rm "s3://$media/kyc/_probe.txt" --profile haat --region eu-west-2

# Copied to Mumbai (give it a minute): COMPLETED
aws s3api head-object --profile haat --region eu-west-2 --bucket $media --key site-media/_probe.txt --query ReplicationStatus
aws s3 rm "s3://$media/site-media/_probe.txt" --profile haat --region eu-west-2

# The daily database copy in Mumbai. Check the route first:
Get-Output eu-west-2 haat-main DailyIndiaBackupCopy
# rds-replication: status "replicating", then "active"
aws rds describe-db-instance-automated-backups --profile haat --region ap-south-1 `
  --query "DBInstanceAutomatedBackups[].[DBInstanceIdentifier,Status,BackupRetentionPeriod]" --output table
# aws-backup: from the morning after the deploy (00:30 UTC), one recovery point a day
aws backup list-recovery-points-by-backup-vault --profile haat --region ap-south-1 --backup-vault-name haat-db-india `
  --query "RecoveryPoints[].[CreationDate,Status]" --output table
```

S3 replication copies objects written **after** the rule exists. The cutover
file sync runs after these stacks, so every file reaches Mumbai.

**Copy each Supabase bucket on its own.** `products`, `site-media`, `story`
and `refund-evidence` go to the media bucket (`S3_PUBLIC_BUCKET`); `kyc` and
`docs` go to the private bucket (`S3_PRIVATE_BUCKET`). The cutover's
`copy-storage` command does this. Never sync the whole backup folder
(`E:\haat-backups\...\storage`) into the media bucket. CloudFront would
refuse to serve the KYC and customs files, but they would still sit in the
wrong bucket and be replicated with it.

---

## Media domain later

If DNS validation is slow, launch with `useCustomDomain: false`. Media is then
served at `https://dxxxx.cloudfront.net` (output `MediaPublicBaseUrl`); use
that as `MEDIA_PUBLIC_BASE_URL`. When the certificate is ready:

1. Set `useCustomDomain: true` and re-run `deploy.ps1`. CloudFront is updated
   in place, and the `cloudfront.net` address keeps working.
2. Do step 6, then change `MEDIA_PUBLIC_BASE_URL` to
   `https://media.haatglobal.com`.

Rows already rewritten to the `cloudfront.net` address keep working. Swapping
them to the media domain later is one more prefix swap.

## Backups in India

Indian law wants a daily copy of the books of account on servers in India
(ADR-014). There are two routes; `indiaBackup` in `params.local.json` picks
one, and the stack output `DailyIndiaBackupCopy` says which is on.

| Route | How | When |
| --- | --- | --- |
| `rds-replication` | RDS copies its automated backups to Mumbai continuously, encrypted with the replica stack's KMS key, and keeps them 14 days. Point-in-time restore works in Mumbai. | `auto` picks it when the preflight says RDS supports London to Mumbai. |
| `aws-backup` | AWS Backup takes a snapshot every day at 00:30 UTC (06:00 IST) into vault `haat-db-london` and copies it to vault `haat-db-india` in Mumbai. Both are kept 14 days. Restore is to that day's snapshot. | `auto` picks it when RDS cannot replicate from London to Mumbai. |

Either route is switched on in its own update pass after the database exists,
so if it fails, only that update is rolled back. If the replication pass fails
(the stack rejects the properties, or RDS refuses the KMS key), set
`"indiaBackup": "aws-backup"` and re-run; that pass switches on the AWS
Backup plan instead.

With `aws-backup`, the first copy reaches Mumbai at the first 00:30 UTC run
after the deploy. Check it with the step 9 command. If AWS Backup reports that
RDS is not enabled for it, turn RDS on under AWS Backup, **Settings**,
**Service opt-in** (eu-west-2).

## Cost estimate

**Rough estimate only**, in USD per month: on-demand list prices as best
known for London and Mumbai, before credits and tax, at today's size (23 MB
database, about 255 MB of files). Check with the AWS Pricing Calculator.

| Item | Basis | Per month |
| --- | --- | --- |
| RDS db.t4g.small, Multi-AZ | about $0.07/hour x 730 | about $52 |
| RDS gp3 storage, 20 GB, Multi-AZ | about $0.27 per GB | about $5 |
| Public IPv4 address (RDS) | $0.005/hour | about $4 |
| Backups in London (14 days) | free up to the 20 GB allocated | $0 |
| Backup copies in Mumbai (either route) | storage + transfer, under 1 GB | under $1 |
| AWS Backup snapshots in London (`aws-backup` route only) | 14 daily snapshots, under 1 GB | under $1 |
| Performance Insights | 7-day retention is free | $0 |
| CloudWatch Logs (slow queries, 30 days) | low volume | under $1 |
| Secrets Manager (master + haat_app) | $0.40 per secret | about $1 |
| KMS key in Mumbai | $1 per key | $1 |
| S3, both regions, versioned | under 1 GB + requests | under $1 |
| S3 replication London to Mumbai | $0.02 per GB | under $1 |
| CloudFront | first 1 TB and 10M requests a month are free | $0 at today's traffic |
| Database traffic to Vercel | same region, public IP | under $2 |
| Cost budget | | $0 |
| **Total** | | **about $65** (about $35 with `dbMultiAZ: false`) |

## Operating notes

- **Master password.** It rotates every 7 days; always read it from Secrets
  Manager. The app never uses it.
- **Minor upgrades.** These happen automatically in the maintenance window,
  Sunday 22:30-23:30 UTC (Monday 04:00-05:00 IST). Never set
  `dbEngineVersion` lower than what is running. Check with
  `aws rds describe-db-instances --profile haat --region eu-west-2 --db-instance-identifier haat-db --query "DBInstances[0].EngineVersion"`.
- **Backups.** They run daily at 21:30-22:00 UTC (03:00-03:30 IST) and are
  kept 14 days in London. The copy in Mumbai is kept 14 days as well (see
  [Backups in India](#backups-in-india)). Deleting the stack keeps a final
  snapshot, and the automated backups stay for the rest of their 14 days.
- **Slow-query log.** Statements slower than 1 s go to CloudWatch (30 days)
  with their bind values cut out (`log_parameter_max_length = 0`), so session
  tokens and password hashes never reach the log. If the preflight found
  that RDS does not allow that setting, `DBSlowQueryLog` is `off` and nothing
  is logged by duration; Performance Insights, when on, still shows the slow
  queries.
- **Connections.** postgres.js opens up to 10 connections per function
  instance (`lib/db/client.ts`). Watch `DatabaseConnections` in CloudWatch,
  and compare with `show max_connections;`.
- **CORS.** After cutover, remove `https://*.vercel.app` from
  `corsAllowedOrigins` and re-run.
- **Old versions.** A replaced or deleted file stays recoverable for 90 days,
  in both London and Mumbai, then expires.
- **Design notes.**
  - The private bucket uses S3-managed encryption (AES-256), not KMS. ADR-014
    says KMS; that can be switched later, with KMS permissions added for the
    app user and the replication role.
  - `haat_app` owns the schema so that migrations and the restore can run as
    it, and the app connects as `haat_app` too. This is a known gap against
    ADR-014 (Connectivity), which asks for a runtime role that owns nothing.
    It cannot be closed by a grant alone. Every table has row level security
    on with no policies (`drizzle/rls.sql`), and only the owner bypasses it,
    so a non-owner role would see no rows and be refused every write. The
    follow-up is a `haat_runtime` login role with DML grants and default
    privileges, plus either a policy for it on every table (including tables
    that future migrations add) or RLS turned off on RDS. Rehearse it on a
    copy before switching `DATABASE_URL`. Until then, keep the `haat_app` URL
    out of every Vercel environment except Production.

## Troubleshooting

- **A stack is in `ROLLBACK_COMPLETE`.** Its first create failed. The script
  prints the reason. Fix the cause, then
  `aws cloudformation delete-stack --profile haat --region <region> --stack-name <stack>`,
  and re-run. Buckets and the KMS key are deleted with a failed **first**
  create (`RetainExceptOnCreate`), so the names are free again.
- **The certificate stays `PENDING_VALIDATION`.** Check that the Hostinger
  Name is the host part only, that `Resolve-DnsName` returns the target, and
  that no CAA record blocks Amazon (step 0).
- **"PostgreSQL x.y is not offered".** Set `dbEngineVersion` to the newest
  17.x the script lists.
- **CloudFront "account must be verified".** See step 0.6.

## Teardown

Only if the move is abandoned. **This deletes the production database.**

1. Delete the app's access keys. CloudFormation cannot delete a user that
   still has keys:

   ```powershell
   aws iam list-access-keys --profile haat --user-name haat-app-storage --query "AccessKeyMetadata[].AccessKeyId" --output text
   aws iam delete-access-key --profile haat --user-name haat-app-storage --access-key-id <id>
   ```

2. Set `dbDeletionProtection` to `false` and re-run `deploy.ps1`.
3. Delete the main stack:

   ```powershell
   aws cloudformation delete-stack --profile haat --region eu-west-2 --stack-name haat-main
   aws cloudformation wait stack-delete-complete --profile haat --region eu-west-2 --stack-name haat-main
   ```

   What happens to each piece:
   - **Database:** RDS takes a final snapshot first, which is kept and billed
     until you delete it. Its automated backups are kept too
     (`DeleteAutomatedBackups: false`), so point-in-time restore still works
     for the rest of their 14 days. List them with
     `aws rds describe-db-instance-automated-backups --profile haat --region eu-west-2`.
   - **AWS Backup** (`aws-backup` route only): the plan is deleted. The vaults
     `haat-db-london` and `haat-db-india` are kept with their snapshots, which
     expire after 14 days. Delete each empty vault in the AWS Backup console.
   - **Buckets:** kept. Empty them in the S3 console (**Empty** removes every
     version), then delete them.
   - **CloudFront:** CloudFormation disables and deletes it, which takes
     15 minutes or more.

   Then remove the `media` CNAME in Hostinger.
4. Replicated backups in Mumbai: list them with
   `aws rds describe-db-instance-automated-backups --profile haat --region ap-south-1`.
   Delete them with `delete-db-instance-automated-backup` only when the
   Indian retention need is met.
5. Delete the replica stack:

   ```powershell
   aws cloudformation delete-stack --profile haat --region ap-south-1 --stack-name haat-replica
   ```

   Its buckets and KMS key are kept. Empty and delete the buckets. Schedule
   the key's deletion only once no backup encrypted with it is left:
   `aws kms schedule-key-deletion --profile haat --region ap-south-1 --key-id <arn> --pending-window-in-days 30`.
6. Delete the certificate stack, then remove its validation CNAME in
   Hostinger:

   ```powershell
   aws cloudformation delete-stack --profile haat --region us-east-1 --stack-name haat-media-cert
   ```

   This fails while a CloudFront distribution still uses the certificate.

The budget is deleted with the main stack.
