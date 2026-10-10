import "server-only";

/**
 * Settings reads — server-only.
 *
 * `getSettings(section)` returns the effective settings for a section: the
 * stored document merged over coded defaults (lib/settings/schema.ts). Reads
 * are cached in-process for a short TTL because pricing and shipping consult
 * them on hot paths (every cart render); an admin save clears the local cache
 * immediately, and other server instances converge within the TTL.
 *
 * Failure mode: if the row can't be read — the table hasn't been migrated
 * yet, or the database blips — the last good value (or the defaults) is
 * returned and the error is reported. A settings read must never be the
 * reason a buyer can't check out.
 */

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { platformSettings } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { resolveSection, type SettingsOf, type SettingsSection } from "./schema";

const TTL_MS = 30_000;
const cache = new Map<SettingsSection, { at: number; value: unknown }>();

export async function getSettings<S extends SettingsSection>(section: S): Promise<SettingsOf<S>> {
  const hit = cache.get(section);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as SettingsOf<S>;

  try {
    const [row] = await db
      .select({ value: platformSettings.value })
      .from(platformSettings)
      .where(eq(platformSettings.key, section))
      .limit(1);
    const value = resolveSection(section, row?.value ?? null);
    cache.set(section, { at: Date.now(), value });
    return value;
  } catch (err) {
    log.warn(
      { section, err: err instanceof Error ? err.message : String(err) },
      "settings read failed — serving last known / default values",
    );
    if (hit) return hit.value as SettingsOf<S>;
    return resolveSection(section, null);
  }
}

/** Read several sections at once. */
export async function getSettingsMany<const S extends readonly SettingsSection[]>(
  ...sections: S
): Promise<{ [K in S[number]]: SettingsOf<K> }> {
  const values = await Promise.all(sections.map((s) => getSettings(s)));
  const out = {} as Record<string, unknown>;
  sections.forEach((s, i) => {
    out[s] = values[i];
  });
  return out as { [K in S[number]]: SettingsOf<K> };
}

/** Drop cached values so the next read hits the database. */
export function invalidateSettingsCache(section?: SettingsSection): void {
  if (section) cache.delete(section);
  else cache.clear();
}

/** Convenience: the current marketplace margin in basis points. */
export async function currentMarkupBps(): Promise<number> {
  return (await getSettings("pricing")).markupBps;
}
