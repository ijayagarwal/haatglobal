// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  copyColumns,
  copyInSql,
  copyOutSql,
  digestSql,
  type ForeignKey,
  type ForeignKeyColumns,
  isScannableType,
  orphanCountSql,
  quoteIdent,
  remainingScanSql,
  rowTextExpr,
  sessionSettingsSql,
  type TableInfo,
  topoOrder,
  truncateSql,
} from "@/scripts/aws/lib/sql";

const col = (name: string, extra: Partial<TableInfo["columns"][number]> = {}) => ({
  name,
  type: "text",
  notNull: false,
  default: null,
  identity: "",
  generated: "",
  collatable: true,
  ...extra,
});

const products: TableInfo = {
  name: "products",
  columns: [
    col("id", { type: "uuid", collatable: false, notNull: true }),
    col("title"),
    col("search_tsv", { type: "tsvector", generated: "s", collatable: false }),
    col("seq", { type: "bigint", identity: "a", collatable: false }),
    col("created_at", { type: "timestamp with time zone", collatable: false }),
  ],
  primaryKey: ["id"],
};

describe("quoteIdent", () => {
  it("doubles embedded quotes", () => {
    expect(quoteIdent('we"ird')).toBe('"we""ird"');
    expect(quoteIdent("users")).toBe('"users"');
  });
});

describe("copy column lists", () => {
  it("leaves generated columns out and keeps identity columns", () => {
    expect(copyColumns(products)).toEqual(["id", "title", "seq", "created_at"]);
  });

  it("builds explicit COPY statements on the public schema", () => {
    const cols = copyColumns(products);
    expect(copyOutSql("products", cols)).toBe(
      'COPY "public"."products" ("id", "title", "seq", "created_at") TO STDOUT',
    );
    expect(copyInSql("products", cols)).toBe(
      'COPY "public"."products" ("id", "title", "seq", "created_at") FROM STDIN',
    );
  });

  it("truncates every table in one statement, never CASCADE", () => {
    const sql = truncateSql(["users", "orders"]);
    expect(sql).toBe('TRUNCATE TABLE "public"."users", "public"."orders"');
    expect(sql).not.toMatch(/cascade/i);
  });
});

describe("row text and md5 expression", () => {
  it("sorts columns by name and wraps each in quote_nullable(::text)", () => {
    expect(rowTextExpr(["title", "id", "a"])).toBe(
      `quote_nullable(x."a"::text) || ',' || quote_nullable(x."id"::text) || ',' || quote_nullable(x."title"::text)`,
    );
  });

  it("uses an empty literal when nothing is left", () => {
    expect(rowTextExpr([])).toBe("''");
  });

  it("hashes every column (generated included) in primary-key order", () => {
    const plan = digestSql(products);
    expect(plan.columns).toEqual(["created_at", "id", "search_tsv", "seq", "title"]);
    expect(plan.orderBy).toEqual(["id"]);
    expect(plan.sql).toContain(`ORDER BY x."id")`);
    expect(plan.sql).toContain("SELECT count(*)::text AS n, md5(coalesce(string_agg(");
    expect(plan.sql).toContain(`E'\\n'`);
    expect(plan.sql).toMatch(/FROM "public"\."products" AS x$/);
  });

  it("orders text keys byte-wise so locale differences cannot reorder rows", () => {
    const t: TableInfo = {
      name: "slugs",
      columns: [col("slug"), col("n", { type: "integer", collatable: false })],
      primaryKey: ["slug", "n"],
    };
    expect(digestSql(t).sql).toContain(`ORDER BY x."slug" COLLATE "C", x."n")`);
  });

  it("orders by the row text itself when there is no primary key", () => {
    const t: TableInfo = { name: "log", columns: [col("line")], primaryKey: [] };
    const plan = digestSql(t);
    expect(plan.orderBy).toEqual(["(row text)"]);
    expect(plan.sql).toContain(`ORDER BY (quote_nullable(x."line"::text)) COLLATE "C"`);
  });

  it("drops excluded columns from the row text but keeps the key order", () => {
    const plan = digestSql(products, new Set(["title", "created_at"]));
    expect(plan.columns).toEqual(["id", "search_tsv", "seq"]);
    expect(plan.sql).not.toContain('"title"');
    expect(plan.sql).toContain(`ORDER BY x."id")`);
  });
});

describe("session settings", () => {
  it("pins every setting that changes a value's text", () => {
    const local = sessionSettingsSql(true);
    for (const s of [
      "'TimeZone', 'UTC', true",
      "'DateStyle', 'ISO, YMD', true",
      "'IntervalStyle', 'postgres', true",
      "'extra_float_digits', '3', true",
      "'bytea_output', 'hex', true",
    ]) {
      expect(local).toContain(`set_config(${s})`);
    }
    expect(sessionSettingsSql(false)).toContain("set_config('TimeZone', 'UTC', false)");
  });
});

describe("topoOrder (fallback load order)", () => {
  const fk = (from: string, to: string, name = `${from}_${to}_fk`): ForeignKey => ({
    name,
    from,
    to,
    def: `FOREIGN KEY (x) REFERENCES ${to}(id)`,
    deferrable: false,
  });

  it("loads referenced tables first and ignores self-references", () => {
    const r = topoOrder(
      ["order_items", "orders", "users", "categories"],
      [fk("order_items", "orders"), fk("orders", "users"), fk("categories", "categories")],
    );
    expect(r.cyclic).toEqual([]);
    expect(r.order.indexOf("users")).toBeLessThan(r.order.indexOf("orders"));
    expect(r.order.indexOf("orders")).toBeLessThan(r.order.indexOf("order_items"));
    expect(r.order).toHaveLength(4);
  });

  it("reports cycles with the constraints to drop and re-add", () => {
    const r = topoOrder(["a", "b", "c"], [fk("a", "b"), fk("b", "a"), fk("c", "a")]);
    expect(r.cyclic).toEqual(["a", "b", "c"]);
    expect(r.cycleConstraints.map((c) => c.name).sort()).toEqual(["a_b_fk", "b_a_fk", "c_a_fk"]);
  });

  it("skips constraints that point outside the copied set", () => {
    const r = topoOrder(["orders"], [fk("orders", "auth_users")]);
    expect(r.order).toEqual(["orders"]);
  });
});

describe("leftover-URL scan", () => {
  it("scans text-like and json columns and their arrays only", () => {
    for (const t of ["text", "character varying(255)", "character(2)", "jsonb", "json", "text[]"]) {
      expect(isScannableType(t)).toBe(true);
    }
    for (const t of ["uuid", "integer", "timestamp with time zone", "vector(1536)", "boolean"]) {
      expect(isScannableType(t)).toBe(false);
    }
  });

  it("counts matches per column in one query", () => {
    const sql = remainingScanSql("hero_slides", ["media_url", "meta"], ["supabase\\.co\\y"]);
    expect(sql).toBe(
      `SELECT count(*) FILTER (WHERE "media_url"::text ~* 'supabase\\.co\\y')::text AS "c0", ` +
        `count(*) FILTER (WHERE "meta"::text ~* 'supabase\\.co\\y')::text AS "c1" FROM "public"."hero_slides"`,
    );
  });
});

describe("orphanCountSql (foreign-key check after a replica-mode load)", () => {
  const fk: ForeignKeyColumns = {
    name: "order_items_order_id_fk",
    from: "order_items",
    to: "orders",
    toSchema: "public",
    columns: ["order_id"],
    refColumns: ["id"],
    matchType: "s",
  };

  it("MATCH SIMPLE: counts rows whose non-null key has no parent", () => {
    expect(orphanCountSql(fk)).toBe(
      `SELECT count(*)::text AS n FROM "public"."order_items" AS c WHERE c."order_id" IS NOT NULL AND ` +
        `NOT EXISTS (SELECT 1 FROM "public"."orders" AS p WHERE p."id" = c."order_id")`,
    );
  });

  it("pairs multi-column keys in key order", () => {
    const sql = orphanCountSql({ ...fk, columns: ["a", "b"], refColumns: ["x", "y"] });
    expect(sql).toContain(`c."a" IS NOT NULL AND c."b" IS NOT NULL`);
    expect(sql).toContain(`WHERE p."x" = c."a" AND p."y" = c."b")`);
  });

  it("MATCH FULL: a mix of NULL and non-NULL is an orphan too", () => {
    const sql = orphanCountSql({
      ...fk,
      columns: ["a", "b"],
      refColumns: ["x", "y"],
      matchType: "f",
    });
    expect(sql).toContain(
      `WHERE NOT (c."a" IS NULL AND c."b" IS NULL) AND (c."a" IS NULL OR c."b" IS NULL OR NOT EXISTS`,
    );
  });

  it("quotes identifiers and the referenced schema", () => {
    const sql = orphanCountSql({ ...fk, to: 'we"ird', toSchema: "other" });
    expect(sql).toContain(`FROM "other"."we""ird" AS p`);
  });

  it("refuses mismatched column lists", () => {
    expect(() => orphanCountSql({ ...fk, refColumns: [] })).toThrow(/column lists/);
  });
});
