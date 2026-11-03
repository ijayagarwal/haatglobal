/**
 * rewrite-urls (TARGET ONLY): swap stored Supabase public-object URLs for
 * the media domain, then prove nothing Supabase-shaped is left.
 *
 *   1. In ONE transaction on the target, for each of the five URL columns
 *      (lib/url-rewrite.ts REWRITE_COLUMNS): read every value, apply
 *      lib/integrations/storage/urls.ts rewriteStoredMediaUrl, write back the
 *      changed ones (each UPDATE also matches the old value, and the
 *      affected-row count is checked).
 *   2. In the same transaction, scan EVERY text/varchar/json(b)/array column
 *      in public for "supabase.co" or "auth.haatglobal.com/storage". Any hit
 *      fails the command (the rewrite itself is still committed: it is
 *      correct and idempotent; the hit needs a person).
 *   3. HeadObject in S3 for every stored media URL in those columns.
 *
 * --dry-run rolls the transaction back after printing what would change.
 */

import type { S3Client } from "@aws-sdk/client-s3";
import { loadTables } from "../lib/catalog";
import {
  assertSafeTargets,
  describeDbUrl,
  mediaBaseUrl,
  requireKeys,
  supabaseOrigins,
} from "../lib/config";
import { type Ctx, heading, log } from "../lib/context";
import { applySessionSettings, openTarget, type Tx } from "../lib/pg";
import { runPool, withRetry } from "../lib/pool";
import { clip, formatTable } from "../lib/report";
import { headObject, makeS3, s3ErrorMessage } from "../lib/s3-client";
import { isScannableType, qualified, quoteIdent, quoteLiteral, remainingScanSql } from "../lib/sql";
import { isKnownBucket, mediaUrlToObject, s3TargetFor } from "../lib/storage-plan";
import { planRewrite, REMAINING_PATTERNS, REWRITE_COLUMNS } from "../lib/url-rewrite";

const BATCH = 200;

class DryRunRollback extends Error {}

type MediaRef = { where: string; url: string };

export async function rewriteUrlsCommand(ctx: Ctx): Promise<number> {
  const { env, flags } = ctx;
  requireKeys(env, ["TARGET_DATABASE_URL"], "rewrite-urls");
  assertSafeTargets({ source: env.SOURCE_DATABASE_URL, targets: [env.TARGET_DATABASE_URL] });
  requireKeys(env, ["MEDIA_PUBLIC_BASE_URL", "SUPABASE_URL"], "rewrite-urls");
  const base = mediaBaseUrl(env);
  const origins = supabaseOrigins(env);
  const dryRun = flags["dry-run"] === true;

  heading(`rewrite-urls on ${describeDbUrl(env.TARGET_DATABASE_URL)}${dryRun ? " [DRY RUN]" : ""}`);
  log(`from: ${origins.map((o) => `${o}/storage/v1/object/public/`).join(", ")}`);
  log(`to:   ${base}/`);

  const dst = openTarget(env.TARGET_DATABASE_URL, "haat-migrate-rewrite", ctx.verbose);
  const rows: string[][] = [];
  const remaining: string[] = [];
  const mediaRefs: MediaRef[] = [];
  let totalChanged = 0;

  try {
    await dst
      .begin(async (tx: Tx) => {
        await applySessionSettings(tx, true);
        const tables = await loadTables(tx);

        for (const { table, column } of REWRITE_COLUMNS) {
          const info = tables.get(table);
          if (!info?.columns.some((c) => c.name === column)) {
            throw new Error(`${table}.${column} does not exist on the target.`);
          }
          if (info.primaryKey.length !== 1) {
            throw new Error(`${table} needs a single-column primary key for the rewrite.`);
          }
          const pk = quoteIdent(info.primaryKey[0]);
          const col = quoteIdent(column);
          const current = (await tx.unsafe(
            `SELECT ${pk}::text AS pk, ${col} AS value FROM ${qualified(table)}`,
          )) as unknown as Array<{ pk: string; value: string | null }>;
          const plan = planRewrite(current, origins, base);

          for (let i = 0; i < plan.changes.length; i += BATCH) {
            const batch = plan.changes.slice(i, i + BATCH);
            const values = batch.map(
              (_, j) => `($${j * 3 + 1}::text, $${j * 3 + 2}::text, $${j * 3 + 3}::text)`,
            );
            const params = batch.flatMap((c) => [c.pk, c.from, c.to]);
            const result = await tx.unsafe(
              `UPDATE ${qualified(table)} AS x SET ${col} = v.new_value
               FROM (VALUES ${values.join(", ")}) AS v(pk, old_value, new_value)
               WHERE x.${pk}::text = v.pk AND x.${col} = v.old_value`,
              params,
            );
            if (result.count !== batch.length) {
              throw new Error(
                `${table}.${column}: expected to update ${batch.length} rows, updated ${result.count}. Rolled back.`,
              );
            }
          }
          totalChanged += plan.changes.length;
          rows.push([
            `${table}.${column}`,
            String(current.length),
            String(plan.changes.length),
            String(plan.alreadyMedia),
            String(plan.untouched),
            String(plan.nulls),
          ]);
          const changed = new Map(plan.changes.map((c) => [c.pk, c.to]));
          for (const r of current) {
            const url = changed.get(r.pk) ?? r.value;
            if (url?.startsWith(`${base}/`))
              mediaRefs.push({ where: `${table}.${column} ${r.pk}`, url });
          }
        }

        // Anything Supabase-shaped left anywhere in public?
        for (const [name, info] of [...tables.entries()].sort(([a], [b]) => a.localeCompare(b))) {
          const cols = info.columns.filter((c) => isScannableType(c.type)).map((c) => c.name);
          if (cols.length === 0) continue;
          const [counts] = (await tx.unsafe(
            remainingScanSql(name, cols, REMAINING_PATTERNS),
          )) as unknown as Array<Record<string, string>>;
          for (const [i, c] of cols.entries()) {
            const n = Number(counts[`c${i}`]);
            if (n === 0) continue;
            const sample = (await tx.unsafe(
              `SELECT ${quoteIdent(c)}::text AS v FROM ${qualified(name)}
               WHERE ${REMAINING_PATTERNS.map((p) => `${quoteIdent(c)}::text ~* ${quoteLiteral(p)}`).join(" OR ")} LIMIT 2`,
            )) as unknown as Array<{ v: string }>;
            remaining.push(
              `${name}.${c}: ${n} row(s), e.g. ${sample.map((s) => clip(s.v, 100)).join(" | ")}`,
            );
          }
        }

        if (dryRun) throw new DryRunRollback();
      })
      .catch((e) => {
        if (!(e instanceof DryRunRollback)) throw e;
      });
  } finally {
    await dst.end({ timeout: 5 });
  }

  heading(dryRun ? "Would rewrite (rolled back)" : "Rewritten (committed)");
  log(formatTable(["Column", "Rows", "Rewritten", "Already media", "Other", "Null"], rows));
  log(`\n${totalChanged} URL(s) ${dryRun ? "would be rewritten" : "rewritten"}.`);

  heading("Supabase references left in public");
  if (remaining.length === 0) log("None.");
  for (const r of remaining) log(`  ${r}`);

  heading("Media URLs vs S3");
  let missing: string[] = [];
  if (flags["skip-s3-check"] === true) {
    log("Skipped (--skip-s3-check).");
  } else {
    missing = await checkMediaKeys(ctx, mediaRefs, base);
  }

  const ok = remaining.length === 0 && missing.length === 0;
  log(`\n${ok ? "GO" : "NO-GO"}: rewrite-urls${dryRun ? " (dry run)" : ""} finished.`);
  return ok ? 0 : 1;
}

async function checkMediaKeys(
  ctx: Ctx,
  refs: readonly MediaRef[],
  base: string,
): Promise<string[]> {
  requireKeys(ctx.env, ["S3_REGION", "S3_PUBLIC_BUCKET", "S3_PRIVATE_BUCKET"], "the S3 check");
  const buckets = {
    publicBucket: ctx.env.S3_PUBLIC_BUCKET,
    privateBucket: ctx.env.S3_PRIVATE_BUCKET,
  };
  const s3: S3Client = makeS3(ctx.env);
  const missing: string[] = [];
  const unique = [...new Map(refs.map((r) => [r.url, r])).values()];
  await runPool(unique, 8, async (ref) => {
    const obj = mediaUrlToObject(ref.url, base);
    if (!obj || !isKnownBucket(obj.bucket)) {
      missing.push(`${ref.where}: ${ref.url} (not a known bucket path)`);
      return;
    }
    const target = s3TargetFor(buckets, obj.bucket, obj.name);
    try {
      const head = await withRetry(() => headObject(s3, target.Bucket, target.Key));
      if (!head) missing.push(`${ref.where}: s3://${target.Bucket}/${target.Key}`);
    } catch (e) {
      missing.push(`${ref.where}: ${s3ErrorMessage(e)}`);
    }
  });
  log(`${unique.length} distinct media URL(s) checked, ${missing.length} missing.`);
  for (const m of missing.slice(0, 50)) log(`  MISSING ${clip(m, 200)}`);
  return missing;
}
