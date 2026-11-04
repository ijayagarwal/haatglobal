/**
 * Client-IP resolver — Plan P4.C085.
 *
 * Pins the priority order: x-real-ip (Vercel-stamped) → first segment
 * of x-forwarded-for → "unknown" (so the rate limiter still buckets
 * the request, just into the shared "unknown" key). cf-connecting-ip
 * is client-controlled here and must never be trusted.
 */

import { describe, expect, it } from "vitest";
import { resolveClientIp } from "@/lib/security/client-ip";

function mockHeaders(map: Record<string, string>) {
  return {
    get(name: string) {
      return map[name.toLowerCase()] ?? null;
    },
  };
}

describe("resolveClientIp", () => {
  it("ignores a client-supplied cf-connecting-ip (the site is not behind Cloudflare)", () => {
    expect(
      resolveClientIp(
        mockHeaders({
          "cf-connecting-ip": "203.0.113.42",
          "x-real-ip": "198.51.100.9",
          "x-forwarded-for": "10.0.0.2, 1.2.3.4",
        }),
      ),
    ).toBe("198.51.100.9");
    expect(resolveClientIp(mockHeaders({ "cf-connecting-ip": "203.0.113.42" }))).toBe("unknown");
  });

  it("falls back to x-real-ip", () => {
    expect(resolveClientIp(mockHeaders({ "x-real-ip": "198.51.100.7" }))).toBe("198.51.100.7");
  });

  it("falls back to the first segment of x-forwarded-for", () => {
    expect(resolveClientIp(mockHeaders({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }))).toBe(
      "203.0.113.5",
    );
  });

  it("trims whitespace on the x-forwarded-for first segment", () => {
    expect(resolveClientIp(mockHeaders({ "x-forwarded-for": "   203.0.113.5   , 10.0.0.1" }))).toBe(
      "203.0.113.5",
    );
  });

  it("returns 'unknown' when no header is set", () => {
    expect(resolveClientIp(mockHeaders({}))).toBe("unknown");
  });

  it("treats empty x-forwarded-for as missing", () => {
    expect(resolveClientIp(mockHeaders({ "x-forwarded-for": "" }))).toBe("unknown");
  });
});
