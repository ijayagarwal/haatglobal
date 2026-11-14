// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { countryForIp, resetIpCountryCache } from "@/lib/geo/ip-country";
import { countryFromHeaders } from "@/lib/geo/request-country";

const headers = (map: Record<string, string>) => ({
  get: (name: string) => map[name.toLowerCase()] ?? null,
});

describe("countryFromHeaders", () => {
  it("prefers a CDN-stamped country and never looks the IP up then", () => {
    const lookup = vi.fn(() => "US");
    expect(
      countryFromHeaders(headers({ "x-vercel-ip-country": "in", "x-real-ip": "1.2.3.4" }), lookup),
    ).toBe("IN");
    expect(countryFromHeaders(headers({ "cf-ipcountry": "GB" }), lookup)).toBe("GB");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("falls back to the GeoIP lookup of x-real-ip when no header names a country", () => {
    const lookup = vi.fn((ip: string) => (ip === "103.21.244.1" ? "IN" : null));
    expect(countryFromHeaders(headers({ "x-real-ip": " 103.21.244.1 " }), lookup)).toBe("IN");
    expect(lookup).toHaveBeenCalledWith("103.21.244.1");
  });

  it("ignores the unknown-country marker and malformed values", () => {
    const lookup = vi.fn(() => "SG");
    expect(
      countryFromHeaders(headers({ "cf-ipcountry": "XX", "x-real-ip": "8.8.8.8" }), lookup),
    ).toBe("SG");
    expect(
      countryFromHeaders(headers({ "x-country": "<script>", "x-real-ip": "8.8.8.8" }), lookup),
    ).toBe("SG");
  });

  it("returns null when nothing identifies the visitor", () => {
    expect(countryFromHeaders(headers({}), () => "US")).toBeNull();
  });
});

describe("countryForIp", () => {
  beforeEach(() => resetIpCountryCache());

  it("returns null (site falls back to its default) when the database file is missing", () => {
    expect(countryForIp("81.2.69.160", "/nonexistent/country.mmdb")).toBeNull();
  });

  it("returns null for missing or unknown addresses without touching the database", () => {
    expect(countryForIp(null)).toBeNull();
    expect(countryForIp("unknown")).toBeNull();
  });
});
