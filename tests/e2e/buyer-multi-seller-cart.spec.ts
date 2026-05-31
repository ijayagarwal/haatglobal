import { expect, test } from "@playwright/test";
import { config } from "dotenv";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { products, sellers } from "../../lib/db/schema";

/**
 * P3.C098 — Multi-seller cart: 3 distinct sellers, 3 distinct bundles.
 *
 * The cart MUST split lines by seller and charge one shipping rate per
 * bundle, not per line (Spec §7 / P3.C042). This spec exercises that
 * by seeding the buyer's cart with one piece from three different
 * sellers and asserting:
 *
 *   • /cart renders three distinct bundle headers (one per seller),
 *   • each bundle quotes its own "Ships in N–M business days" ETA,
 *   • the summary card aggregates them under one "Summary" heading.
 *
 * Three sellers used:
 *   • Priya Sharma (Sharma Handlooms)         — verified · Banarasi shawl
 *   • Rajesh Kumar (Studio Neel)              — new      · blue-pottery vase
 *   • Sophie Mathew (Kochi Spice Collective)  — verified · Malabar pepper
 *
 * Why localStorage seeding instead of three clicks: the click flow is
 * the same one buyer-purchase-flow covers and is exercised by the
 * seeded-product render spec. Click-and-hydrate-and-Radix-drawer-and-
 * Escape across three iterations adds chained timing failure modes
 * that don't bear on the multi-seller contract. Direct seeding leaves
 * the surface under test honest: /cart's bundle grouping + per-bundle
 * shipping aggregation.
 */

const SLUGS = [
  "handwoven-banarasi-silk-shawl-madder-red-ground",
  "hand-thrown-blue-pottery-vase-cobalt-floral",
  "malabar-black-pepper-single-estate-250-g",
];

type SeedLine = { productId: string; sellerId: string; title: string; slug: string };

async function loadSeededLines(slugs: string[]): Promise<SeedLine[] | null> {
  config({ path: ".env.local" });
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("DIRECT_URL or DATABASE_URL not set");
  const client = postgres(url, { max: 1, prepare: false });
  const db = drizzle(client);
  const rows = await db
    .select({
      productId: products.id,
      sellerId: sellers.id,
      title: products.titleEn,
      slug: products.slug,
      status: products.status,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(inArray(products.slug, slugs));
  await client.end();
  const matched = rows.filter((r) => r.status === "published" && r.slug !== null);
  if (matched.length !== slugs.length) return null;
  // Preserve the order so seller-bundle assertions are deterministic.
  return slugs
    .map((s) => matched.find((r) => r.slug === s))
    .filter((r): r is NonNullable<typeof r> => r !== undefined)
    .map((r) => ({
      productId: r.productId,
      sellerId: r.sellerId,
      title: r.title,
      slug: r.slug as string,
    }));
}

test.describe("buyer multi-seller cart", () => {
  test("three sellers → three bundles → each shipping quoted separately", async ({ page }) => {
    test.setTimeout(120_000);

    const lines = await loadSeededLines(SLUGS);
    test.skip(lines === null, "Run `npm run db:seed:phase2` to populate seed data.");
    if (lines === null) return; // narrowing for TS

    // Land on the storefront origin so localStorage writes scope to it.
    await page.goto("/");
    await page.evaluate((seedLines) => {
      window.localStorage.setItem(
        "haat-cart",
        JSON.stringify({
          state: {
            items: seedLines.map((l) => ({
              productId: l.productId,
              sellerId: l.sellerId,
              quantity: 1,
              displayTitle: l.title,
              displaySlug: l.slug,
              addedAt: Date.now(),
            })),
            lastAddedAt: null,
            drawerOpen: false,
          },
          version: 0,
        }),
      );
    }, lines);

    await page.goto("/cart");
    await expect(page.getByRole("heading", { name: "Hold what you love." })).toBeVisible();

    // Three bundle headers — CartBundle renders one <h2> per seller with
    // users.name as the heading text (the artisan's own name, not the
    // legal business name). Assert each appears.
    await expect(page.getByRole("heading", { level: 2, name: "Priya Sharma" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Rajesh Kumar" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Sophie Mathew" })).toBeVisible();

    // Each bundle has its own "Ships in N–M business days" line — three
    // separate quotes is the structural contract we're verifying.
    const etaRows = page.getByText(/Ships in \d+–\d+ business days/);
    await expect(etaRows.nth(2)).toBeVisible();

    // The summary card aggregates the three bundles' shipping into one
    // total — present once on the page in the right-column summary.
    await expect(page.getByRole("heading", { level: 2, name: "Summary" })).toBeVisible();

    // The checkout CTA is the link version (Button asChild Link), labeled
    // "Checkout · {total}". Match the prefix to dodge FX formatting.
    await expect(page.getByRole("link", { name: /^Checkout/ }).first()).toBeVisible();
  });
});
