/**
 * preflight: one GO/NO-GO table before the rehearsal or the cutover.
 *
 * Checks, all read-only except the throwaway `SET session_replication_role`
 * probe on the target admin session:
 *   env keys present · source ≠ target, target not Supabase ·
 *   source reachable, read-only, UTF8 · target admin (TLS, extensions, app
 *   role, replica mode) · target app (TLS, owner, journal) · both S3 buckets ·
 *   one known public object through MEDIA_PUBLIC_BASE_URL (CloudFront) and
 *   NOT directly from S3 · the Supabase Storage API with the service key.
 */

import { assertSafeTargets, mediaBaseUrl, parseDbUrl } from "../lib/config";
import { type Ctx, heading, log } from "../lib/context";
import { errorMessage, openReadOnly, openTarget, scalar, withReadOnlySnapshot } from "../lib/pg";
import { type CheckResult, formatGoNoGo, overallVerdict } from "../lib/report";
import { listPrefix, makeS3, s3ErrorMessage } from "../lib/s3-client";
import { s3TargetFor, supabaseObjectPath } from "../lib/storage-plan";

const REQUIRED = [
  "SOURCE_DATABASE_URL",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "TARGET_ADMIN_DATABASE_URL",
  "TARGET_DATABASE_URL",
  "S3_REGION",
  "S3_PUBLIC_BUCKET",
  "S3_PRIVATE_BUCKET",
  "MEDIA_PUBLIC_BASE_URL",
];

function encodedPath(bucket: string, name: string): string {
  return supabaseObjectPath(bucket, name);
}

export async function preflightCommand(ctx: Ctx): Promise<number> {
  const { env } = ctx;
  const results: CheckResult[] = [];
  const add = (check: string, status: CheckResult["status"], detail: string) => {
    results.push({ check, status, detail });
    if (ctx.verbose) log(`  ${check}: ${status} ${detail}`);
  };
  heading("preflight");

  const missing = REQUIRED.filter((k) => !env[k]);
  add(
    "env file",
    missing.length === 0 ? "GO" : "NO-GO",
    missing.length === 0 ? `all ${REQUIRED.length} keys set` : `missing ${missing.join(", ")}`,
  );
  if (missing.length > 0) {
    log(formatGoNoGo(results));
    return 1;
  }
  if (!env.AWS_PROFILE)
    add("AWS profile", "WARN", "AWS_PROFILE not set; using the default credential chain");

  try {
    assertSafeTargets({
      source: env.SOURCE_DATABASE_URL,
      targets: [env.TARGET_ADMIN_DATABASE_URL, env.TARGET_DATABASE_URL],
    });
    add("source/target guard", "GO", "target is not Supabase and not the source server");
  } catch (e) {
    add("source/target guard", "NO-GO", errorMessage(e));
    log(formatGoNoGo(results));
    return 1;
  }

  // Source.
  // Assigned inside a callback; the cast keeps TypeScript from narrowing it to null.
  let probe = null as { bucket: string; name: string } | null;
  const src = openReadOnly(env.SOURCE_DATABASE_URL, "haat-preflight", ctx.verbose);
  try {
    await withReadOnlySnapshot(src, async (tx) => {
      const version = await scalar(tx, "SHOW server_version");
      const encoding = await scalar(tx, "SHOW server_encoding");
      const tables = await scalar(
        tx,
        "SELECT count(*)::text FROM pg_tables WHERE schemaname = 'public'",
      );
      const objects = await scalar(tx, "SELECT count(*)::text FROM storage.objects");
      const [p] = (await tx.unsafe(
        `SELECT bucket_id AS bucket, name FROM storage.objects
         WHERE bucket_id IN ('site-media', 'products') AND name NOT LIKE '%/.emptyFolderPlaceholder'
         ORDER BY bucket_id DESC, name LIMIT 1`,
      )) as unknown as Array<{ bucket: string; name: string }>;
      probe = p ?? null;
      add(
        "source database",
        encoding === "UTF8" ? "GO" : "NO-GO",
        `Postgres ${version}, ${encoding}, read-only, ${tables} public tables, ${objects} storage objects`,
      );
    });
  } catch (e) {
    add("source database", "NO-GO", errorMessage(e));
  } finally {
    await src.end({ timeout: 5 });
  }
  const forced = typeof ctx.flags["media-probe"] === "string" ? ctx.flags["media-probe"] : null;
  if (forced) {
    const slash = forced.indexOf("/");
    probe = { bucket: forced.slice(0, slash), name: forced.slice(slash + 1) };
  }

  // Target admin.
  const appUser = parseDbUrl(env.TARGET_DATABASE_URL).user;
  const admin = openTarget(env.TARGET_ADMIN_DATABASE_URL, "haat-preflight", ctx.verbose);
  try {
    const version = await scalar(admin, "SHOW server_version");
    const ssl = await scalar(
      admin,
      "SELECT ssl::text FROM pg_stat_ssl WHERE pid = pg_backend_pid()",
    );
    const vector = await scalar(
      admin,
      "SELECT extversion FROM pg_extension WHERE extname = 'vector'",
    );
    const role = await scalar(admin, "SELECT rolname FROM pg_roles WHERE rolname = $1", [appUser]);
    let replica = "replica mode permitted";
    try {
      await admin.unsafe("SET session_replication_role = replica");
      await admin.unsafe("RESET session_replication_role");
    } catch {
      replica = "replica mode refused (copy-db falls back to FK order)";
    }
    const ok = ssl === "true" && vector !== null && role !== null;
    add(
      "target admin",
      ok ? "GO" : "NO-GO",
      `Postgres ${version}, TLS ${ssl === "true" ? "on" : "OFF"}, vector ${vector ?? "MISSING (run prepare-target)"}, role ${appUser} ${role ? "exists" : "MISSING (run prepare-target)"}, ${replica}`,
    );
  } catch (e) {
    add("target admin", "NO-GO", errorMessage(e));
  } finally {
    await admin.end({ timeout: 5 });
  }

  // Target app role.
  const app = openTarget(env.TARGET_DATABASE_URL, "haat-preflight", ctx.verbose);
  try {
    const who = await scalar(app, "SELECT current_user");
    const ssl = await scalar(app, "SELECT ssl::text FROM pg_stat_ssl WHERE pid = pg_backend_pid()");
    const owner = await scalar(
      app,
      "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database()",
    );
    const journal = await scalar(
      app,
      "SELECT CASE WHEN to_regclass('drizzle.__drizzle_migrations') IS NULL THEN 'none' ELSE (SELECT count(*)::text FROM drizzle.__drizzle_migrations) END",
    );
    const tables = await scalar(
      app,
      "SELECT count(*)::text FROM pg_tables WHERE schemaname = 'public'",
    );
    add(
      "target app role",
      ssl === "true" && owner === who ? "GO" : "NO-GO",
      `${who}, TLS ${ssl === "true" ? "on" : "OFF"}, database owner ${owner}, migrations ${journal}, ${tables} public tables`,
    );
  } catch (e) {
    add("target app role", "NO-GO", errorMessage(e));
  } finally {
    await app.end({ timeout: 5 });
  }

  // S3.
  const s3 = makeS3(env);
  for (const [label, bucket] of [
    ["S3 public bucket", env.S3_PUBLIC_BUCKET],
    ["S3 private bucket", env.S3_PRIVATE_BUCKET],
  ] as const) {
    try {
      // A full listing doubles as a size report; both buckets are small.
      const keys = await listPrefix(s3, bucket, "");
      add(label, "GO", `${bucket}: reachable, ${keys.size} objects`);
    } catch (e) {
      add(label, "NO-GO", `${bucket}: ${s3ErrorMessage(e)}`);
    }
  }

  // Media domain + direct S3 + Supabase Storage API.
  if (!probe) {
    add("media domain", "SKIP", "no public object to probe (pass --media-probe <bucket/name>)");
  } else {
    const { bucket, name } = probe;
    const base = mediaBaseUrl(env);
    const url = `${base}/${encodedPath(bucket, name)}`;
    try {
      const res = await fetch(url, { method: "HEAD" });
      add(
        "media domain",
        res.status === 200 ? "GO" : "NO-GO",
        `HEAD ${url} -> ${res.status}${res.status === 200 ? "" : " (copy-storage not run yet, or CloudFront/DNS not ready)"}`,
      );
    } catch (e) {
      add("media domain", "NO-GO", `${url}: ${errorMessage(e)}`);
    }
    try {
      const target = s3TargetFor(
        { publicBucket: env.S3_PUBLIC_BUCKET, privateBucket: env.S3_PRIVATE_BUCKET },
        bucket,
        name,
      );
      const direct = `https://${target.Bucket}.s3.${env.S3_REGION}.amazonaws.com/${encodedPath(bucket, name)}`;
      const res = await fetch(direct, { method: "HEAD" });
      add(
        "S3 not public",
        res.status === 403 ? "GO" : "WARN",
        `HEAD direct S3 URL -> ${res.status} (expect 403: only CloudFront may read)`,
      );
    } catch (e) {
      add("S3 not public", "WARN", errorMessage(e));
    }
    try {
      const res = await fetch(
        `${env.SUPABASE_URL.replace(/\/+$/, "")}/storage/v1/object/${encodedPath(bucket, name)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          },
        },
      );
      await res.arrayBuffer();
      add(
        "Supabase Storage API",
        res.ok ? "GO" : "NO-GO",
        `download ${bucket}/${name} with the service key -> ${res.status}`,
      );
    } catch (e) {
      add("Supabase Storage API", "NO-GO", errorMessage(e));
    }
  }

  log(formatGoNoGo(results));
  return overallVerdict(results) === "GO" ? 0 : 1;
}
