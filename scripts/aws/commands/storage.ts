/**
 * copy-storage and verify-storage: Supabase Storage → S3.
 *
 * The object list comes from storage.objects over the READ-ONLY source
 * connection. Bytes come from the scratchpad backup (--from-backup <dir>,
 * when its sha256, size and updated_at still match) or are downloaded from
 * the Supabase Storage API with the service-role key (GET only). They land
 * in S3 at "<bucket>/<name>" — names byte-identical to Supabase's, spaces
 * and unicode included — in S3_PUBLIC_BUCKET or S3_PRIVATE_BUCKET.
 *
 * copy-storage is idempotent: HeadObject first, skip when the size matches
 * (and the recorded source updated_at, when there is one). Re-run it during
 * the cutover window to pick up the delta since the rehearsal.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { S3Client } from "@aws-sdk/client-s3";
import {
  isPublicBucket,
  PRIVATE_BUCKETS,
  PUBLIC_BUCKETS,
} from "../../../lib/integrations/storage/types";
import { listFlag, stringFlag } from "../lib/args";
import { requireKeys } from "../lib/config";
import { type Ctx, heading, log } from "../lib/context";
import { openReadOnly, withReadOnlySnapshot } from "../lib/pg";
import { runPool, withRetry } from "../lib/pool";
import { clip, formatBytes, formatTable } from "../lib/report";
import { headObject, listPrefix, makeS3, putObject, s3ErrorMessage } from "../lib/s3-client";
import {
  backupFilePath,
  compareBucket,
  isKnownBucket,
  isRiskyPublicType,
  META_SOURCE_SHA256,
  META_SOURCE_UPDATED_AT,
  type S3Buckets,
  type SourceObject,
  s3TargetFor,
  supabaseObjectPath,
  uploadDecision,
  uploadHeadersFor,
} from "../lib/storage-plan";

const CONCURRENCY = 8;

/** storage.objects, read in one read-only snapshot. */
export async function listSourceObjects(ctx: Ctx): Promise<SourceObject[]> {
  requireKeys(ctx.env, ["SOURCE_DATABASE_URL"], "the storage listing");
  const src = openReadOnly(ctx.env.SOURCE_DATABASE_URL, "haat-migrate-storage", ctx.verbose);
  try {
    const rows = await withReadOnlySnapshot(
      src,
      (tx) =>
        tx.unsafe(`
          SELECT bucket_id AS bucket, name,
                 (metadata->>'size') AS size, metadata->>'mimetype' AS mimetype,
                 updated_at::text AS updated_at
          FROM storage.objects
          ORDER BY bucket_id, name`) as unknown as Promise<
          Array<{
            bucket: string;
            name: string;
            size: string | null;
            mimetype: string | null;
            updated_at: string | null;
          }>
        >,
    );
    const only = new Set(listFlag(ctx.flags.buckets));
    return rows
      .filter((r) => only.size === 0 || only.has(r.bucket))
      .map((r) => ({
        bucket: r.bucket,
        name: r.name,
        size: r.size === null || r.size === "" ? null : Number(r.size),
        mimetype: r.mimetype,
        updatedAt: r.updated_at,
      }));
  } finally {
    await src.end({ timeout: 5 });
  }
}

function s3Buckets(ctx: Ctx): S3Buckets {
  requireKeys(ctx.env, ["S3_REGION", "S3_PUBLIC_BUCKET", "S3_PRIVATE_BUCKET"], "S3 access");
  return { publicBucket: ctx.env.S3_PUBLIC_BUCKET, privateBucket: ctx.env.S3_PRIVATE_BUCKET };
}

type BackupEntry = { sha256?: string; size?: number; updatedAt?: string | null; error?: string };

function loadBackup(dir: string): Map<string, BackupEntry & { file: string }> {
  const manifestPath = join(dir, "storage-manifest.json");
  if (!existsSync(manifestPath))
    throw new Error(`${manifestPath} not found (is the backup finished?)`);
  const entries = JSON.parse(readFileSync(manifestPath, "utf8")) as Array<
    BackupEntry & { bucket: string; name: string }
  >;
  return new Map(
    entries.map((e) => [
      `${e.bucket}/${e.name}`,
      { ...e, file: backupFilePath(dir, e.bucket, e.name) },
    ]),
  );
}

function sha256(buf: Uint8Array): string {
  return createHash("sha256").update(buf).digest("hex");
}

/** GET from the Supabase Storage API with the service-role key. Never writes. */
async function downloadFromSupabase(ctx: Ctx, o: SourceObject): Promise<Buffer> {
  const base = ctx.env.SUPABASE_URL.replace(/\/+$/, "");
  const key = ctx.env.SUPABASE_SERVICE_ROLE_KEY;
  const res = await fetch(`${base}/storage/v1/object/${supabaseObjectPath(o.bucket, o.name)}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${key}`, apikey: key },
  });
  if (!res.ok) throw new Error(`download HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

type BucketStats = {
  objects: number;
  uploaded: number;
  skipped: number;
  failed: number;
  bytesUploaded: number;
  fromBackup: number;
  downloaded: number;
};

export async function copyStorageCommand(ctx: Ctx): Promise<number> {
  const dryRun = ctx.flags["dry-run"] === true;
  const force = ctx.flags.force === true;
  const backupDir = stringFlag(ctx.flags["from-backup"]);
  if (!backupDir)
    requireKeys(ctx.env, ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"], "copy-storage");
  const buckets = s3Buckets(ctx);

  heading(
    `copy-storage -> s3://${buckets.publicBucket} (public), s3://${buckets.privateBucket} (private)`,
  );
  const objects = await listSourceObjects(ctx);
  const unknown = [...new Set(objects.map((o) => o.bucket))].filter((b) => !isKnownBucket(b));
  if (unknown.length > 0) {
    throw new Error(
      `Source buckets with no S3 mapping: ${unknown.join(", ")}. Nothing was uploaded.`,
    );
  }
  log(`${objects.length} source objects`);
  const risky = objects.filter(
    (o) => isKnownBucket(o.bucket) && isPublicBucket(o.bucket) && isRiskyPublicType(o.mimetype),
  );
  if (risky.length > 0) {
    log(
      `WARNING: ${risky.length} public object(s) with a non-media type (served sandboxed by CloudFront):`,
    );
    for (const o of risky.slice(0, 20)) log(`  ${o.bucket}/${o.name} (${o.mimetype ?? "no type"})`);
  }

  const backup = backupDir ? loadBackup(backupDir) : null;
  if (backup) log(`backup manifest: ${backup.size} entries in ${backupDir}`);
  const s3: S3Client = makeS3(ctx.env);
  const stats = new Map<string, BucketStats>();
  const failures: string[] = [];
  let done = 0;

  const bytesFor = async (
    o: SourceObject,
  ): Promise<{ body: Buffer; via: "backup" | "download" }> => {
    const b = backup?.get(`${o.bucket}/${o.name}`);
    if (b?.sha256 && !b.error && existsSync(b.file) && (b.updatedAt ?? null) === o.updatedAt) {
      const body = readFileSync(b.file);
      if (sha256(body) === b.sha256 && (o.size === null || body.byteLength === o.size)) {
        return { body, via: "backup" };
      }
    }
    if (!ctx.env.SUPABASE_URL || !ctx.env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error(
        "not in the backup (or changed since), and no SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY to download it",
      );
    }
    const body = await withRetry(async () => {
      const got = await downloadFromSupabase(ctx, o);
      if (o.size !== null && got.byteLength !== o.size) {
        throw new Error(`downloaded ${got.byteLength} bytes, storage.objects says ${o.size}`);
      }
      return got;
    });
    return { body, via: "download" };
  };

  await runPool(objects, CONCURRENCY, async (o) => {
    const s = stats.get(o.bucket) ?? {
      objects: 0,
      uploaded: 0,
      skipped: 0,
      failed: 0,
      bytesUploaded: 0,
      fromBackup: 0,
      downloaded: 0,
    };
    stats.set(o.bucket, s);
    s.objects++;
    try {
      const target = s3TargetFor(buckets, o.bucket, o.name);
      const head = await withRetry(() => headObject(s3, target.Bucket, target.Key));
      const decision = uploadDecision(o, head, force);
      if (!decision.upload) {
        s.skipped++;
      } else if (dryRun) {
        s.uploaded++;
        if (ctx.verbose) log(`  would upload ${target.Key} (${decision.reason})`);
      } else {
        const { body, via } = await bytesFor(o);
        if (via === "backup") s.fromBackup++;
        else s.downloaded++;
        const metadata: Record<string, string> = { [META_SOURCE_SHA256]: sha256(body) };
        if (o.updatedAt) metadata[META_SOURCE_UPDATED_AT] = o.updatedAt;
        await withRetry(() =>
          putObject(s3, {
            Bucket: target.Bucket,
            Key: target.Key,
            Body: body,
            ...uploadHeadersFor(o),
            Metadata: metadata,
          }),
        );
        s.uploaded++;
        s.bytesUploaded += body.byteLength;
        if (ctx.verbose) log(`  uploaded ${target.Key} (${decision.reason}, via ${via})`);
      }
    } catch (e) {
      s.failed++;
      failures.push(`${o.bucket}/${o.name}: ${s3ErrorMessage(e)}`);
    }
    done++;
    if (done % 100 === 0) log(`  ${done}/${objects.length}`);
  });

  heading(dryRun ? "Plan (dry run: nothing uploaded)" : "Result");
  log(
    formatTable(
      [
        "Bucket",
        "Objects",
        dryRun ? "Would upload" : "Uploaded",
        "Skipped",
        "Failed",
        "Bytes up",
        "Backup",
        "Download",
      ],
      [...stats.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([b, s]) => [
          b,
          String(s.objects),
          String(s.uploaded),
          String(s.skipped),
          String(s.failed),
          formatBytes(s.bytesUploaded),
          String(s.fromBackup),
          String(s.downloaded),
        ]),
    ),
  );
  for (const f of failures.slice(0, 50)) log(`FAILED ${clip(f, 200)}`);
  if (failures.length > 50) log(`... and ${failures.length - 50} more failures`);
  log(
    failures.length === 0
      ? "\nGO: copy-storage finished."
      : `\nNO-GO: ${failures.length} object(s) failed.`,
  );
  return failures.length === 0 ? 0 : 1;
}

export async function verifyStorageCommand(ctx: Ctx): Promise<number> {
  const buckets = s3Buckets(ctx);
  heading("verify-storage: storage.objects vs S3");
  const objects = await listSourceObjects(ctx);
  const s3 = makeS3(ctx.env);
  const only = new Set(listFlag(ctx.flags.buckets));
  const names = [
    ...new Set([...objects.map((o) => o.bucket), ...PUBLIC_BUCKETS, ...PRIVATE_BUCKETS]),
  ]
    .filter((b) => only.size === 0 || only.has(b))
    .sort();

  const rows: string[][] = [];
  let problems = 0;
  const details: string[] = [];
  for (const bucket of names) {
    if (!isKnownBucket(bucket)) {
      rows.push([
        bucket,
        String(objects.filter((o) => o.bucket === bucket).length),
        "-",
        "-",
        "-",
        "-",
        "NO S3 MAPPING",
      ]);
      problems++;
      continue;
    }
    const target = s3TargetFor(buckets, bucket, "");
    const listing = await listPrefix(s3, target.Bucket, target.Key);
    const cmp = compareBucket(bucket, objects, listing);
    const bad = cmp.missing.length + cmp.sizeMismatch.length;
    problems += bad;
    rows.push([
      bucket,
      `${cmp.sourceCount} / ${formatBytes(cmp.sourceBytes)}`,
      `${cmp.s3Count} / ${formatBytes(cmp.s3Bytes)}`,
      String(cmp.missing.length),
      String(cmp.sizeMismatch.length),
      String(cmp.extra.length),
      bad === 0 ? "equal" : "MISMATCH",
    ]);
    for (const m of cmp.missing.slice(0, 20)) details.push(`missing  ${bucket}/${m}`);
    for (const m of cmp.sizeMismatch.slice(0, 20)) {
      details.push(`size     ${bucket}/${m.name}: source ${m.source}, S3 ${m.s3}`);
    }
    for (const x of cmp.extra.slice(0, 5))
      details.push(`extra    ${bucket}/${x} (not on the source; harmless)`);
  }
  log(
    formatTable(
      ["Bucket", "Source (n / bytes)", "S3 (n / bytes)", "Missing", "Size diff", "Extra", "Result"],
      rows,
    ),
  );
  for (const d of details) log(d);
  log(
    problems === 0
      ? "\nGO: every source object is in S3 with the same size."
      : `\nNO-GO: ${problems} problem(s).`,
  );
  return problems === 0 ? 0 : 1;
}
