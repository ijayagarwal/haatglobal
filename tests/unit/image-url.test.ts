import { describe, expect, it } from "vitest";
import { normalizeImageUrl, parseImageUrlsCell } from "@/lib/seller/image-url";

describe("normalizeImageUrl", () => {
  it("accepts a plain https image link", () => {
    const r = normalizeImageUrl("https://cdn.example.com/photos/kurta.jpg");
    expect(r).toEqual({ ok: true, url: "https://cdn.example.com/photos/kurta.jpg" });
  });

  it("accepts an extension-less CDN link — most CDNs have no extension", () => {
    const r = normalizeImageUrl("https://res.cloudinary.com/demo/image/upload/v1/sample");
    expect(r.ok).toBe(true);
  });

  it("keeps the query string (signed CDN links need it)", () => {
    const r = normalizeImageUrl("https://bucket.s3.amazonaws.com/a.jpg?X-Amz-Signature=abc");
    expect(r.ok && r.url).toContain("X-Amz-Signature=abc");
  });

  it("trims surrounding whitespace", () => {
    const r = normalizeImageUrl("   https://cdn.example.com/a.jpg   ");
    expect(r).toEqual({ ok: true, url: "https://cdn.example.com/a.jpg" });
  });

  it("drops the fragment so duplicates still match", () => {
    const a = normalizeImageUrl("https://cdn.example.com/a.jpg#top");
    const b = normalizeImageUrl("https://cdn.example.com/a.jpg");
    expect(a.ok && b.ok && a.url === b.url).toBe(true);
  });

  it("rejects http — browsers block mixed content on a secure page", () => {
    const r = normalizeImageUrl("http://cdn.example.com/a.jpg");
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.message).toMatch(/https/i);
  });

  it("rejects javascript: and data: payloads", () => {
    expect(normalizeImageUrl("javascript:alert(1)").ok).toBe(false);
    expect(normalizeImageUrl("data:image/png;base64,iVBORw0KGgo=").ok).toBe(false);
  });

  it("rejects credentials embedded in the link", () => {
    expect(normalizeImageUrl("https://user:pass@cdn.example.com/a.jpg").ok).toBe(false);
  });

  it("rejects localhost and private ranges buyers can't reach", () => {
    for (const url of [
      "https://localhost/a.jpg",
      "https://127.0.0.1/a.jpg",
      "https://10.0.0.5/a.jpg",
      "https://192.168.1.20/a.jpg",
      "https://172.16.4.4/a.jpg",
      "https://172.31.9.9/a.jpg",
      "https://169.254.1.1/a.jpg",
    ]) {
      expect(normalizeImageUrl(url).ok, url).toBe(false);
    }
  });

  it("allows public IPs outside the private blocks", () => {
    expect(normalizeImageUrl("https://172.15.0.1/a.jpg").ok).toBe(true);
    expect(normalizeImageUrl("https://172.32.0.1/a.jpg").ok).toBe(true);
  });

  it("rejects an intranet hostname with no dot", () => {
    expect(normalizeImageUrl("https://fileserver/a.jpg").ok).toBe(false);
  });

  it("rejects empty, garbage, and over-long input", () => {
    expect(normalizeImageUrl("").ok).toBe(false);
    expect(normalizeImageUrl("   ").ok).toBe(false);
    expect(normalizeImageUrl("just some text").ok).toBe(false);
    expect(normalizeImageUrl(`https://cdn.example.com/${"a".repeat(2100)}.jpg`).ok).toBe(false);
  });
});

describe("parseImageUrlsCell", () => {
  it("returns nothing for a blank cell", () => {
    expect(parseImageUrlsCell(undefined)).toEqual({ urls: [], errors: [] });
    expect(parseImageUrlsCell("   ")).toEqual({ urls: [], errors: [] });
  });

  it("splits on comma, pipe, semicolon and whitespace", () => {
    const { urls } = parseImageUrlsCell(
      "https://a.com/1.jpg, https://b.com/2.jpg | https://c.com/3.jpg;https://d.com/4.jpg",
    );
    expect(urls).toHaveLength(4);
  });

  it("does not split a URL on its own slashes or colon", () => {
    const { urls } = parseImageUrlsCell("https://cdn.example.com/a/b/c.jpg?x=1:2");
    expect(urls).toEqual(["https://cdn.example.com/a/b/c.jpg?x=1:2"]);
  });

  it("dedupes repeated links", () => {
    const { urls } = parseImageUrlsCell("https://a.com/1.jpg, https://a.com/1.jpg");
    expect(urls).toEqual(["https://a.com/1.jpg"]);
  });

  it("reports each rejected link instead of silently dropping it", () => {
    const { urls, errors } = parseImageUrlsCell("https://a.com/1.jpg, http://b.com/2.jpg");
    expect(urls).toEqual(["https://a.com/1.jpg"]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("b.com");
  });

  it("caps at the max and says so", () => {
    const many = Array.from({ length: 12 }, (_, i) => `https://a.com/${i}.jpg`).join(",");
    const { urls, errors } = parseImageUrlsCell(many, 10);
    expect(urls).toHaveLength(10);
    expect(errors.some((e) => e.includes("first 10"))).toBe(true);
  });
});
