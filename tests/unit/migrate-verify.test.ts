// @vitest-environment node
import { describe, expect, it } from "vitest";
import { diffFingerprints } from "@/scripts/aws/commands/write-check";
import { diffSchemas, type SchemaSnapshot } from "@/scripts/aws/lib/catalog";
import { checkSourceAgainstLocal, compareJournals } from "@/scripts/aws/lib/journal";
import { type CopyManifest, manifestDigest, variantKey } from "@/scripts/aws/lib/manifest";
import type { TableInfo } from "@/scripts/aws/lib/sql";

const table = (name: string, cols: string[] = ["id"]): TableInfo => ({
  name,
  columns: cols.map((c) => ({
    name: c,
    type: c === "id" ? "uuid" : "text",
    notNull: c === "id",
    default: c === "id" ? "gen_random_uuid()" : null,
    identity: "",
    generated: "",
    collatable: c !== "id",
  })),
  primaryKey: ["id"],
});

function snapshot(over: Partial<SchemaSnapshot> = {}): SchemaSnapshot {
  return {
    tables: new Map([["users", table("users", ["id", "email"])]]),
    constraints: new Map([["users.users_pkey", "p: PRIMARY KEY (id)"]]),
    indexes: new Map([
      ["users.users_pkey", "CREATE UNIQUE INDEX users_pkey ON public.users USING btree (id)"],
    ]),
    enums: new Map([["role", ["buyer", "seller", "admin"]]]),
    sequences: new Map([["counter_seq", "42/true"]]),
    rls: new Map([["users", "on"]]),
    extensions: new Map([
      ["vector", "0.8.0 (public)"],
      ["pg_graphql", "1.5.11 (graphql)"],
    ]),
    ...over,
  };
}

describe("diffSchemas", () => {
  it("finds nothing between identical schemas", () => {
    expect(diffSchemas(snapshot(), snapshot())).toEqual([]);
  });

  it("treats a pending migration's tables as notes, not errors", () => {
    const target = snapshot({
      tables: new Map([
        ["users", table("users", ["id", "email"])],
        ["auth_users", table("auth_users")],
      ]),
      constraints: new Map([
        ["users.users_pkey", "p: PRIMARY KEY (id)"],
        ["auth_users.auth_users_pkey", "p: PRIMARY KEY (id)"],
      ]),
      extensions: new Map([["vector", "0.8.0 (public)"]]),
    });
    const d = diffSchemas(snapshot(), target);
    expect(d.filter((x) => x.severity === "error")).toEqual([]);
    expect(d).toContainEqual(
      expect.objectContaining({ severity: "info", kind: "table", object: "auth_users" }),
    );
    expect(d.some((x) => x.object.startsWith("auth_users."))).toBe(false);
    expect(d).toContainEqual(expect.objectContaining({ severity: "info", object: "pg_graphql" }));
  });

  it("flags missing columns, changed defaults, enum order and sequence drift", () => {
    const target = snapshot({
      tables: new Map([["users", { ...table("users", ["id"]) }]]),
      enums: new Map([["role", ["seller", "buyer", "admin"]]]),
      sequences: new Map([["counter_seq", "41/true"]]),
    });
    const errors = diffSchemas(snapshot(), target).filter((x) => x.severity === "error");
    expect(errors.map((e) => `${e.kind}:${e.object}`).sort()).toEqual([
      "column:users.email",
      "enum:role",
      "sequence:counter_seq",
    ]);

    const changed = snapshot();
    const users = changed.tables.get("users") as TableInfo;
    users.columns[0] = { ...users.columns[0], default: "uuid_generate_v4()" };
    expect(diffSchemas(snapshot(), changed)[0]).toMatchObject({
      severity: "error",
      object: "users.id",
      detail: "default: source gen_random_uuid() | target uuid_generate_v4()",
    });
  });

  it("warns on extra objects of shared tables and notes RLS differences", () => {
    const target = snapshot({
      indexes: new Map([
        ["users.users_pkey", "CREATE UNIQUE INDEX users_pkey ON public.users USING btree (id)"],
        [
          "users.users_email_idx",
          "CREATE INDEX users_email_idx ON public.users USING btree (email)",
        ],
      ]),
      rls: new Map([["users", "off"]]),
      extensions: new Map([["pg_graphql", "1.5.11 (graphql)"]]),
    });
    const d = diffSchemas(snapshot(), target);
    expect(d).toContainEqual(expect.objectContaining({ severity: "warn", kind: "index" }));
    expect(d).toContainEqual(
      expect.objectContaining({ severity: "info", kind: "row level security" }),
    );
    expect(d).toContainEqual(
      expect.objectContaining({ severity: "warn", kind: "extension", object: "vector" }),
    );
  });
});

describe("migration journals", () => {
  const local = [
    { tag: "0063_a", hash: "h63", createdAt: "63" },
    { tag: "0064_b", hash: "h64", createdAt: "64" },
    { tag: "0065_auth_tables", hash: "h65", createdAt: "65" },
  ];
  const source = [
    { hash: "h63", createdAt: "63" },
    { hash: "h64", createdAt: "64" },
  ];

  it("accepts a target that is ahead only by pending local migrations", () => {
    const cmp = compareJournals(source, [...source, { hash: "h65", createdAt: "65" }], local);
    expect(cmp.missingOnTarget).toEqual([]);
    expect(cmp.extraOnTarget).toEqual([
      { hash: "h65", createdAt: "65", tag: "0065_auth_tables", pending: true },
    ]);
    expect(cmp.identical).toBe(false);
  });

  it("reports missing rows and unknown extras", () => {
    const cmp = compareJournals(source, [source[0], { hash: "zzz", createdAt: "70" }], local);
    expect(cmp.missingOnTarget).toEqual([source[1]]);
    expect(cmp.extraOnTarget[0]).toMatchObject({ tag: null, pending: false });
  });

  it("is identical for identical journals", () => {
    expect(compareJournals(source, source, local).identical).toBe(true);
  });

  it("explains a production migration whose local file changed", () => {
    const r = checkSourceAgainstLocal([{ hash: "edited", createdAt: "64" }], local);
    expect(r.ok).toBe(false);
    expect(r.problems[0]).toMatch(/^0064_b: applied on the source with hash edited/);
    expect(checkSourceAgainstLocal(source, local)).toEqual({ ok: true, problems: [] });
  });
});

describe("copy manifest", () => {
  const manifest: CopyManifest = {
    version: 1,
    takenAt: "2026-11-04 19:31:00+00",
    source: "s",
    target: "t",
    tables: {
      hero_slides: {
        rows: 6,
        md5: "full",
        columns: [],
        orderBy: ["id"],
        variants: { [variantKey(["mobile_media_url", "media_url"])]: "without-urls" },
      },
    },
    sequences: {},
  };

  it("returns the digest for the requested exclusions, order-insensitive", () => {
    expect(manifestDigest(manifest, "hero_slides", new Set())).toEqual({ rows: 6, md5: "full" });
    expect(
      manifestDigest(manifest, "hero_slides", new Set(["media_url", "mobile_media_url"])),
    ).toEqual({
      rows: 6,
      md5: "without-urls",
    });
    expect(manifestDigest(manifest, "hero_slides", new Set(["media_url"]))).toBeNull();
    expect(manifestDigest(manifest, "users", new Set())).toBeNull();
  });
});

describe("write-check fingerprints", () => {
  it("lists only what moved", () => {
    const before = { takenAt: "a", entries: { "public.orders": "5 rows", "writes.orders": "10" } };
    const after = {
      takenAt: "b",
      entries: { "public.orders": "5 rows", "writes.orders": "11", "auth.users": "192 rows" },
    };
    expect(diffFingerprints(before, after)).toEqual([
      ["auth.users", "(absent)", "192 rows"],
      ["writes.orders", "10", "11"],
    ]);
    expect(diffFingerprints(before, before)).toEqual([]);
  });
});
