// @vitest-environment node
import { describe, expect, it } from "vitest";
import { mediaBaseUrl, supabaseOrigins } from "@/scripts/aws/lib/config";
import { mediaUrlToObject, supabaseObjectPath } from "@/scripts/aws/lib/storage-plan";
import {
  looksLikeSupabaseReference,
  planRewrite,
  REWRITE_COLUMNS,
  REWRITTEN_COLUMN_KEYS,
} from "@/scripts/aws/lib/url-rewrite";

const CANONICAL = "https://ojerbgsrdqaoqjvhwecn.supabase.co";
const CUSTOM = "https://auth.haatglobal.com";
const BASE = "https://media.haatglobal.com";
const origins = [CANONICAL, CUSTOM];

describe("planRewrite", () => {
  it("swaps both Supabase origins for the media base, tail untouched", () => {
    const plan = planRewrite(
      [
        { pk: "1", value: `${CANONICAL}/storage/v1/object/public/products/s1/a.jpg` },
        { pk: "2", value: `${CUSTOM}/storage/v1/object/public/site-media/hero.mp4?v=3` },
      ],
      origins,
      BASE,
    );
    expect(plan.changes).toEqual([
      {
        pk: "1",
        from: `${CANONICAL}/storage/v1/object/public/products/s1/a.jpg`,
        to: `${BASE}/products/s1/a.jpg`,
      },
      {
        pk: "2",
        from: `${CUSTOM}/storage/v1/object/public/site-media/hero.mp4?v=3`,
        to: `${BASE}/site-media/hero.mp4?v=3`,
      },
    ]);
  });

  it("keeps percent-encoding as stored, and the result still finds the S3 key", () => {
    const name = "s 1/café #2.jpg";
    const stored = `${CANONICAL}/storage/v1/object/public/${supabaseObjectPath("products", name)}`;
    const [change] = planRewrite([{ pk: "1", value: stored }], origins, BASE).changes;
    expect(change.to).toBe(`${BASE}/products/s%201/caf%C3%A9%20%232.jpg`);
    expect(mediaUrlToObject(change.to, BASE)?.key).toBe(`products/${name}`);
  });

  it("handles an unencoded stored URL the same way", () => {
    const stored = `${CANONICAL}/storage/v1/object/public/products/s 1/a b.jpg`;
    const [change] = planRewrite([{ pk: "1", value: stored }], origins, BASE).changes;
    expect(change.to).toBe(`${BASE}/products/s 1/a b.jpg`);
    expect(mediaUrlToObject(change.to, BASE)?.key).toBe("products/s 1/a b.jpg");
  });

  it("counts already-rewritten, other and null values, and is idempotent", () => {
    const rows = [
      { pk: "1", value: `${BASE}/products/a.jpg` },
      { pk: "2", value: "/categories/textiles.webp" },
      { pk: "3", value: "https://supabase.com" },
      { pk: "4", value: `${CANONICAL}/storage/v1/object/sign/kyc/a.pdf?token=x` },
      { pk: "5", value: null },
    ];
    expect(planRewrite(rows, origins, `${BASE}/`)).toEqual({
      changes: [],
      alreadyMedia: 1,
      untouched: 3,
      nulls: 1,
    });
  });
});

describe("columns and leftovers", () => {
  it("rewrites exactly the five measured columns", () => {
    expect(REWRITE_COLUMNS).toHaveLength(5);
    expect(REWRITTEN_COLUMN_KEYS).toEqual([
      "product_media.url",
      "hero_slides.media_url",
      "hero_slides.mobile_media_url",
      "recognition_logos.href",
      "order_items.photo_url_snapshot",
    ]);
  });

  it("spots Supabase hosts but not supabase.com links", () => {
    expect(looksLikeSupabaseReference(`${CANONICAL}/storage/v1/object/public/a`)).toBe(true);
    expect(looksLikeSupabaseReference(`${CUSTOM}/storage/v1/object/public/a`)).toBe(true);
    expect(looksLikeSupabaseReference("https://supabase.com/partners")).toBe(false);
    expect(looksLikeSupabaseReference(`${BASE}/products/a.jpg`)).toBe(false);
  });
});

describe("origin and base config", () => {
  it("rewrites from the project URL plus the custom domain by default", () => {
    expect(supabaseOrigins({ SUPABASE_URL: `${CANONICAL}/` })).toEqual([CANONICAL, CUSTOM]);
    expect(
      supabaseOrigins({
        SUPABASE_URL: CANONICAL,
        SUPABASE_PUBLIC_ORIGINS: `${CANONICAL}, https://x.example`,
      }),
    ).toEqual([CANONICAL, "https://x.example"]);
  });

  it("requires an https media base and strips its trailing slash", () => {
    expect(mediaBaseUrl({ MEDIA_PUBLIC_BASE_URL: `${BASE}/` })).toBe(BASE);
    expect(() => mediaBaseUrl({ MEDIA_PUBLIC_BASE_URL: "http://media.haatglobal.com" })).toThrow(
      /https/,
    );
    expect(() => mediaBaseUrl({})).toThrow(/required/);
  });
});
