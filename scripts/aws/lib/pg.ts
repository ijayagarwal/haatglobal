/**
 * Connections for the migration tools, and the COPY pipe between them.
 *
 * Source (Supabase) connections are ALWAYS read-only, three ways over:
 *   1. default_transaction_read_only=on as a startup parameter;
 *   2. every source access runs inside BEGIN … READ ONLY (withReadOnlySnapshot);
 *   3. that transaction checks transaction_read_only = on before doing anything.
 *
 * One connection per client (max: 1), so session-level SETs stick and COPY
 * streams never share a socket with another query. A COPY OUT gets a
 * connection of its own that nothing else ever uses (readCopyOut). max_lifetime: 0 stops
 * postgres.js recycling that connection after 30-60 minutes, which would
 * silently drop SET ROLE / session_replication_role mid-run.
 */

import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import postgres from "postgres";
import { sessionSettingsSql } from "./sql";

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;
export type Db = Sql | Tx;

/** sslmode in the URL wins; otherwise `fallback`. */
function sslOption(url: string, fallback: "require" | "prefer"): { ssl?: "require" | "prefer" } {
  try {
    if (new URL(url).searchParams.has("sslmode")) return {};
  } catch {
    // parseDbUrl reports bad URLs with a clearer message.
  }
  return { ssl: fallback };
}

function quietNotices(verbose: boolean) {
  return (n: postgres.Notice) => {
    if (verbose) console.info(`  notice: ${n.message}`);
  };
}

/** A read-only connection. Used for the source, and for both sides of verify. */
export function openReadOnly(url: string, appName: string, verbose = false): Sql {
  return postgres(url, {
    max: 1,
    max_lifetime: 0,
    prepare: false,
    connect_timeout: 30,
    idle_timeout: 0,
    onnotice: quietNotices(verbose),
    ...sslOption(url, "prefer"),
    connection: { application_name: appName, default_transaction_read_only: true },
  });
}

/** A read-write connection to the RDS target. TLS is required unless the URL says otherwise. */
export function openTarget(url: string, appName: string, verbose = false): Sql {
  return postgres(url, {
    max: 1,
    max_lifetime: 0,
    prepare: false,
    connect_timeout: 30,
    idle_timeout: 0,
    onnotice: quietNotices(verbose),
    ...sslOption(url, "require"),
    connection: { application_name: appName },
  });
}

export async function applySessionSettings(db: Db, local: boolean): Promise<void> {
  await db.unsafe(sessionSettingsSql(local));
}

/**
 * Run `fn` inside one REPEATABLE READ, READ ONLY transaction (a consistent
 * snapshot of the whole database), with SESSION_SETTINGS applied. Throws
 * before calling `fn` if the transaction is somehow not read-only.
 */
export async function withReadOnlySnapshot<T>(
  sql: Sql,
  fn: (tx: Tx) => Promise<T>,
  opts: { importSnapshot?: string } = {},
): Promise<T> {
  const result = await sql.begin("isolation level repeatable read read only", async (tx) => {
    if (opts.importSnapshot) {
      // Must be the first statement of the transaction.
      await tx.unsafe(`SET TRANSACTION SNAPSHOT '${opts.importSnapshot.replace(/'/g, "''")}'`);
    }
    const [ro] = await tx.unsafe<{ ro: string }[]>(
      "SELECT current_setting('transaction_read_only') AS ro",
    );
    if (ro?.ro !== "on") {
      throw new Error("Refusing: the read-only transaction reports transaction_read_only=off.");
    }
    await applySessionSettings(tx, true);
    return fn(tx);
  });
  return result as T;
}

export async function scalar(
  db: Db,
  query: string,
  params: unknown[] = [],
): Promise<string | null> {
  const rows = await db.unsafe(query, params as never[]);
  const first = rows[0] as Record<string, unknown> | undefined;
  if (!first) return null;
  const value = Object.values(first)[0];
  return value === null || value === undefined ? null : String(value);
}

/**
 * Resolve with `work`, or reject once `ms` have passed. On expiry `onExpire`
 * runs first, with the error about to be thrown: the caller ends the
 * connections involved, because a query stuck on a socket stays stuck after
 * its promise is abandoned (and so would the ROLLBACK queued behind it).
 */
export async function withDeadline<T>(
  work: Promise<T>,
  ms: number,
  what: string,
  onExpire?: (reason: Error) => void,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const reason = new Error(`${what} did not finish within ${Math.round(ms / 1000)} s`);
      onExpire?.(reason);
      reject(reason);
    }, ms);
  });
  expired.catch(() => {});
  try {
    return await Promise.race([work, expired]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Where copyTable reads from: the source URL and the snapshot to read in. */
export type CopySource = {
  url: string;
  /** From pg_export_snapshot() in the controlling read-only transaction. */
  snapshotId: string;
  appName: string;
  verbose?: boolean;
};

/** Every chunk of a COPY OUT stream, in order. */
function drain(readable: NodeJS.ReadableStream): Promise<Buffer[]> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    readable.on("data", (chunk: Buffer) => chunks.push(chunk));
    readable.once("end", () => resolve(chunks));
    readable.once("error", reject);
  });
}

/**
 * `COPY … TO STDOUT` of one table, read in `source.snapshotId`, on a fresh
 * read-only connection that is thrown away afterwards.
 *
 * Why a throwaway connection: postgres.js (3.4.9, pinned) pauses the socket
 * when a COPY OUT stream's buffer passes its high-water mark and resumes it
 * only from the stream's read(). When the same socket read also carries
 * CopyDone, the stream ends while the socket is still paused, nothing ever
 * resumes it, and the next statement on that connection never gets an
 * answer (reproduced on PostgreSQL 17 with 17–110 KB tables, plain TCP and
 * TLS). So no statement ever follows a COPY OUT on its connection: digests,
 * catalogs and sequences stay on the controlling connection, which never
 * runs COPY, and this one is ended without waiting for anything.
 *
 * Read-only three ways over, like every source access: the startup
 * parameter, BEGIN … READ ONLY, and the transaction_read_only check. Plain
 * statements, not sql.begin(): begin() would send COMMIT after the COPY.
 *
 * Buffers the whole table in memory: a few MB per table at haat's size.
 */
export async function readCopyOut(
  source: CopySource,
  copyOut: string,
  timeoutMs: number,
): Promise<Buffer[]> {
  const sql = openReadOnly(source.url, source.appName, source.verbose);
  try {
    const work = (async () => {
      await sql.unsafe("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      // Must come before any query in the transaction.
      await sql.unsafe(`SET TRANSACTION SNAPSHOT '${source.snapshotId.replace(/'/g, "''")}'`);
      const ro = await scalar(sql, "SELECT current_setting('transaction_read_only')");
      if (ro !== "on") {
        throw new Error("Refusing: the read-only transaction reports transaction_read_only=off.");
      }
      // COPY's text output depends on these (DateStyle, TimeZone, …), exactly
      // like the digests on the controlling connection.
      await applySessionSettings(sql, true);
      return drain(await sql.unsafe(copyOut).readable());
    })();
    return await withDeadline(work, timeoutMs, "COPY TO STDOUT");
  } finally {
    // timeout 0: do not wait for the COPY's CommandComplete, which a paused
    // socket may never deliver. The read-only transaction is discarded.
    await sql.end({ timeout: 0 }).catch(() => {});
  }
}

/** Joins small chunks (COPY OUT sends one per row) into writes of about `size` bytes. */
export function batchChunks(chunks: readonly Buffer[], size = 256 * 1024): Buffer[] {
  const out: Buffer[] = [];
  let pending: Buffer[] = [];
  let bytes = 0;
  for (const chunk of chunks) {
    pending.push(chunk);
    bytes += chunk.length;
    if (bytes >= size) {
      out.push(Buffer.concat(pending, bytes));
      pending = [];
      bytes = 0;
    }
  }
  if (bytes > 0) out.push(Buffer.concat(pending, bytes));
  return out;
}

/**
 * `COPY … FROM STDIN` on `dst`, fed from `chunks`.
 *
 * postgres.js (3.4.9, pinned) has one sharp edge here: when the server
 * rejects a COPY FROM after the client has finished sending (a bad value in
 * the last chunk, a constraint checked at statement end), the writable's
 * final callback is never called and the pipeline would wait forever. The
 * error does reach the query's internal reject(), so it is trapped there
 * and raced against the pipeline.
 */
export async function writeCopyIn(
  dst: Db,
  copyIn: string,
  chunks: readonly Buffer[],
): Promise<void> {
  const query = dst.unsafe(copyIn);
  const internals = query as unknown as { reject: (e: unknown) => void };
  const originalReject = internals.reject;
  let failCopy: (e: unknown) => void = () => {};
  const serverFailure = new Promise<never>((_, reject) => {
    failCopy = reject;
  });
  serverFailure.catch(() => {});
  internals.reject = (e: unknown) => {
    failCopy(e);
    originalReject(e);
  };
  const writable = await query.writable();
  await Promise.race([pipeline(Readable.from(batchChunks(chunks)), writable), serverFailure]);
}

/**
 * Copy one table: read it from the source snapshot (readCopyOut), then load
 * it on `dst` (writeCopyIn). Returns the bytes moved. `timeoutMs` bounds the
 * read; the caller bounds the whole step with withDeadline and ends its
 * connections on expiry.
 */
export async function copyTable(
  source: CopySource,
  dst: Db,
  copyOut: string,
  copyIn: string,
  timeoutMs = 15 * 60 * 1000,
): Promise<number> {
  const chunks = await readCopyOut(source, copyOut, timeoutMs);
  await writeCopyIn(dst, copyIn, chunks);
  return chunks.reduce((n, c) => n + c.length, 0);
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) {
    const pg = e as Error & { code?: string; detail?: string; where?: string };
    const parts = [pg.message];
    if (pg.code) parts.push(`[${pg.code}]`);
    if (pg.detail) parts.push(`detail: ${pg.detail}`);
    if (pg.where) parts.push(`where: ${pg.where}`);
    return parts.join(" ");
  }
  return String(e);
}
