/**
 * The visitor's country from request headers — one rule for proxy.ts and
 * lib/geo/detect.ts. Pure apart from the injected IP lookup, so it is
 * unit-tested.
 *
 * Order: a CDN-stamped header when one exists (Vercel, Cloudflare), the
 * `x-country` testing override, then the IP address the AWS host's proxy
 * stamps as x-real-ip, looked up in the GeoIP database. Only display
 * currency and shipping estimates hang off this, so a client sending its own
 * header changes nothing but what it sees.
 */

export type HeaderReader = { get(name: string): string | null | undefined };

export function countryFromHeaders(
  headers: HeaderReader,
  lookupIp: (ip: string) => string | null,
): string | null {
  const stamped =
    headers.get("x-vercel-ip-country") ?? headers.get("cf-ipcountry") ?? headers.get("x-country");
  if (stamped && stamped !== "XX" && /^[A-Za-z]{2}$/.test(stamped)) return stamped.toUpperCase();
  const ip = headers.get("x-real-ip")?.trim();
  return ip ? lookupIp(ip) : null;
}
