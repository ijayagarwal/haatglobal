/**
 * Migration config: the --env file, and the guards that keep the source safe.
 *
 * The env file is read with dotenv.parse and never merged into process.env,
 * so nothing else in the process (and nothing in lib/env.ts) sees these
 * values by accident. Keys are documented in scripts/aws/env.example.
 *
 * Pure apart from loadEnvFile (one file read).
 */

import { readFileSync } from "node:fs";
import { parse } from "dotenv";

export type EnvMap = Record<string, string>;

export function loadEnvFile(path: string): EnvMap {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new Error(
      `Cannot read the env file ${path}. Copy scripts/aws/env.example and fill it in.`,
    );
  }
  const parsed = parse(text);
  const out: EnvMap = {};
  for (const [k, v] of Object.entries(parsed)) {
    const value = v.trim();
    if (value !== "") out[k] = value;
  }
  return out;
}

export function requireKeys(env: EnvMap, keys: readonly string[], forWhat: string): void {
  const missing = keys.filter((k) => !env[k]);
  if (missing.length > 0) {
    throw new Error(`${forWhat} needs ${missing.join(", ")} in the env file.`);
  }
}

export type DbEndpoint = {
  host: string;
  port: string;
  database: string;
  user: string;
  password: string;
};

export function parseDbUrl(url: string): DbEndpoint {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error("A database URL in the env file is not a valid URL.");
  }
  if (u.protocol !== "postgres:" && u.protocol !== "postgresql:") {
    throw new Error(`A database URL uses ${u.protocol}; expected postgresql://`);
  }
  return {
    host: u.hostname.toLowerCase(),
    port: u.port || "5432",
    database: decodeURIComponent(u.pathname.replace(/^\//, "")) || "postgres",
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
  };
}

/** user@host:port/db, never the password. Safe to print. */
export function describeDbUrl(url: string): string {
  const e = parseDbUrl(url);
  return `${e.user}@${e.host}:${e.port}/${e.database}`;
}

export function sameServer(a: string, b: string): boolean {
  const x = parseDbUrl(a);
  const y = parseDbUrl(b);
  return x.host === y.host && x.port === y.port;
}

/**
 * Hosts that belong to Supabase (direct, pooler, API) or to haat's Supabase
 * custom domain. A target on any of them is refused: the target gets
 * TRUNCATEd and written.
 */
export function isSupabaseHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return (
    h.endsWith(".supabase.co") ||
    h.endsWith(".supabase.com") ||
    h.endsWith(".supabase.in") ||
    h === "auth.haatglobal.com"
  );
}

/**
 * Refuse any configuration where a write could land on the source. Every
 * command that opens a target calls this before connecting.
 *
 * `selfTest` allows source === target for verify-db only, where the caller
 * opens BOTH sides read-only.
 */
export function assertSafeTargets(opts: {
  source?: string;
  targets: readonly string[];
  selfTest?: boolean;
}): void {
  if (opts.selfTest) return;
  for (const target of opts.targets) {
    const t = parseDbUrl(target);
    if (isSupabaseHost(t.host)) {
      throw new Error(
        `Refusing: target ${describeDbUrl(target)} is a Supabase host. The target must be RDS.`,
      );
    }
    if (opts.source && sameServer(opts.source, target)) {
      throw new Error(
        `Refusing: source and target are the same server (${t.host}:${t.port}). Nothing was changed.`,
      );
    }
  }
  // Admin and app URLs must name the same database, or prepare-target would
  // hand ownership of one database while the schema lands in another.
  if (opts.targets.length > 1) {
    const [first, ...others] = opts.targets.map(parseDbUrl);
    for (const o of others) {
      if (o.host !== first.host || o.port !== first.port || o.database !== first.database) {
        throw new Error(
          "TARGET_ADMIN_DATABASE_URL and TARGET_DATABASE_URL must point at the same host, port and database.",
        );
      }
    }
  }
}

/** Every origin a stored public-object URL may start with. */
export function supabaseOrigins(env: EnvMap): string[] {
  const out = new Set<string>();
  if (env.SUPABASE_URL) out.add(env.SUPABASE_URL.replace(/\/+$/, ""));
  const extra = env.SUPABASE_PUBLIC_ORIGINS ?? "https://auth.haatglobal.com";
  for (const o of extra.split(",")) {
    const v = o.trim().replace(/\/+$/, "");
    if (v) out.add(v);
  }
  return [...out];
}

/** MEDIA_PUBLIC_BASE_URL must be an https origin (optionally with a path), no trailing slash. */
export function mediaBaseUrl(env: EnvMap): string {
  const raw = env.MEDIA_PUBLIC_BASE_URL;
  if (!raw) throw new Error("MEDIA_PUBLIC_BASE_URL is required.");
  const u = new URL(raw);
  if (u.protocol !== "https:") throw new Error("MEDIA_PUBLIC_BASE_URL must be https.");
  return raw.replace(/\/+$/, "");
}
