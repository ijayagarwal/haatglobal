/**
 * MAINTENANCE_MODE parsing. Dependency-free so lib/env.ts can import it.
 *
 * On:  "1" / "true" (also "on" / "yes"), any case, surrounding spaces ignored.
 * Off: unset, blank, "0" / "false" (also "off" / "no").
 * Anything else returns null: lib/env.ts rejects it at boot instead of
 * guessing. Reading a typo such as "ture" as "off" would leave the site open
 * while the cutover copies the database.
 */

const ON = new Set(["1", "true", "on", "yes"]);
const OFF = new Set(["", "0", "false", "off", "no"]);

export function parseMaintenanceFlag(raw: string | undefined): boolean | null {
  if (raw === undefined) return false;
  const value = raw.trim().toLowerCase();
  if (ON.has(value)) return true;
  if (OFF.has(value)) return false;
  return null;
}
