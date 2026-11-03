// @vitest-environment node
/**
 * copy-db's COPY plumbing (scripts/aws/lib/pg.ts).
 *
 * The pure parts always run. The live part needs a THROWAWAY Postgres, named
 * in MIGRATE_TEST_PG_URL (a local cluster, e.g. initdb + pg_ctl on
 * 127.0.0.1); it creates and drops its own tables and refuses any hosted
 * database. It proves the fix for the postgres.js stall: after copying
 * tables of 16–120 KB, the controlling connection still answers.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadForeignKeyColumns } from "@/scripts/aws/lib/catalog";
import {
  batchChunks,
  copyTable,
  openReadOnly,
  openTarget,
  type Sql,
  scalar,
  withDeadline,
  withReadOnlySnapshot,
} from "@/scripts/aws/lib/pg";
import { copyInSql, copyOutSql, orphanCountSql } from "@/scripts/aws/lib/sql";

describe("batchChunks", () => {
  it("joins chunks into writes of at least the batch size, in order", () => {
    const chunks = ["ab", "cd", "ef", "g"].map((s) => Buffer.from(s));
    const out = batchChunks(chunks, 4);
    expect(out.map((b) => b.toString())).toEqual(["abcd", "efg"]);
  });

  it("returns nothing for an empty table", () => {
    expect(batchChunks([])).toEqual([]);
  });
});

describe("withDeadline", () => {
  it("passes the result through when the work finishes in time", async () => {
    let expired = false;
    await expect(
      withDeadline(Promise.resolve(42), 1000, "work", () => {
        expired = true;
      }),
    ).resolves.toBe(42);
    expect(expired).toBe(false);
  });

  it("runs onExpire, then rejects, when the work never finishes", async () => {
    let expired = false;
    await expect(
      withDeadline(new Promise<never>(() => {}), 20, "copy of products", () => {
        expired = true;
      }),
    ).rejects.toThrow(/copy of products did not finish within 0 s/);
    expect(expired).toBe(true);
  });

  it("passes the work's own error through", async () => {
    await expect(withDeadline(Promise.reject(new Error("boom")), 1000, "work")).rejects.toThrow(
      "boom",
    );
  });
});

const LIVE_URL = process.env.MIGRATE_TEST_PG_URL;
if (LIVE_URL && !/@(127\.0\.0\.1|localhost)[:/]/.test(LIVE_URL)) {
  throw new Error("MIGRATE_TEST_PG_URL must point at a throwaway local Postgres (127.0.0.1).");
}

describe.skipIf(!LIVE_URL)("copyTable against a throwaway Postgres", () => {
  const url = LIVE_URL as string;
  let setup: Sql;
  // Row counts around postgres.js's 16 KB high-water mark (rows are ~110 bytes),
  // which stalled the old single-connection copy over TLS and plain TCP.
  const sizes = [50, 160, 200, 250, 1000, 5000];

  beforeAll(async () => {
    setup = openTarget(url, "haat-test-setup");
    const ours = [...sizes.flatMap((n) => [`src_${n}`, `dst_${n}`]), "child", "parent"];
    await setup.unsafe(`DROP TABLE IF EXISTS ${ours.map((t) => `public.${t}`).join(", ")}`);
    for (const n of sizes) {
      await setup.unsafe(`CREATE TABLE public.src_${n} (id int PRIMARY KEY, v text)`);
      await setup.unsafe(`CREATE TABLE public.dst_${n} (id int PRIMARY KEY, v text)`);
      await setup.unsafe(
        `INSERT INTO public.src_${n} SELECT g, repeat('x', 100) FROM generate_series(1, ${n}) g`,
      );
    }
    await setup.unsafe("CREATE TABLE public.parent (id int PRIMARY KEY)");
    await setup.unsafe(
      "CREATE TABLE public.child (id int PRIMARY KEY, parent_id int REFERENCES public.parent (id))",
    );
  });

  afterAll(async () => {
    await setup?.end({ timeout: 5 });
  });

  it("copies every size and the source connection still answers afterwards", async () => {
    const src = openReadOnly(url, "haat-test-src");
    const dst = openTarget(url, "haat-test-dst");
    try {
      await withReadOnlySnapshot(src, async (stx) => {
        const snapshotId = (await scalar(stx, "SELECT pg_export_snapshot()")) as string;
        const source = { url, snapshotId, appName: "haat-test-copy-out" };
        await dst.begin(async (ttx) => {
          for (const n of sizes) {
            const bytes = await withDeadline(
              copyTable(
                source,
                ttx,
                copyOutSql(`src_${n}`, ["id", "v"]),
                copyInSql(`dst_${n}`, ["id", "v"]),
                20_000,
              ),
              30_000,
              `copy of src_${n}`,
            );
            expect(bytes).toBeGreaterThan(n * 100);
            // The statement that never returned before the fix.
            const after = await withDeadline(
              scalar(stx, `SELECT count(*) FROM public.src_${n}`),
              10_000,
              "next source query",
            );
            expect(after).toBe(String(n));
            expect(await scalar(ttx, `SELECT count(*) FROM public.dst_${n}`)).toBe(String(n));
          }
          throw new Error("rollback");
        });
      });
    } catch (e) {
      if ((e as Error).message !== "rollback") throw e;
    } finally {
      await src.end({ timeout: 5 });
      await dst.end({ timeout: 5 });
    }
  }, 120_000);

  it("reads the exported snapshot, not rows committed after it", async () => {
    const src = openReadOnly(url, "haat-test-src");
    const dst = openTarget(url, "haat-test-dst");
    try {
      await withReadOnlySnapshot(src, async (stx) => {
        const snapshotId = (await scalar(stx, "SELECT pg_export_snapshot()")) as string;
        await setup.unsafe("INSERT INTO public.src_50 VALUES (9999, 'late')");
        await dst.begin(async (ttx) => {
          await copyTable(
            { url, snapshotId, appName: "haat-test-copy-out" },
            ttx,
            copyOutSql("src_50", ["id", "v"]),
            copyInSql("dst_50", ["id", "v"]),
            20_000,
          );
          expect(await scalar(ttx, "SELECT count(*) FROM public.dst_50")).toBe("50");
          throw new Error("rollback");
        });
      });
    } catch (e) {
      if ((e as Error).message !== "rollback") throw e;
    } finally {
      await setup.unsafe("DELETE FROM public.src_50 WHERE id = 9999");
      await src.end({ timeout: 5 });
      await dst.end({ timeout: 5 });
    }
  }, 60_000);

  it("finds a row loaded in replica mode that breaks a foreign key", async () => {
    const dst = openTarget(url, "haat-test-dst");
    try {
      await dst.begin(async (ttx) => {
        await ttx.unsafe("SET LOCAL session_replication_role = replica");
        await ttx.unsafe("INSERT INTO public.parent VALUES (1)");
        await ttx.unsafe("INSERT INTO public.child VALUES (1, 1), (2, NULL), (3, 7)");
        const [fk] = (await loadForeignKeyColumns(ttx)).filter((f) => f.from === "child");
        expect(fk?.columns).toEqual(["parent_id"]);
        expect(fk?.refColumns).toEqual(["id"]);
        expect(await scalar(ttx, orphanCountSql(fk as NonNullable<typeof fk>))).toBe("1");
        throw new Error("rollback");
      });
    } catch (e) {
      if ((e as Error).message !== "rollback") throw e;
    } finally {
      await dst.end({ timeout: 5 });
    }
  }, 30_000);
});
