import { expect, test } from "@playwright/test";

/**
 * Cross-browser smoke — Plan P6.C041-045.
 *
 * Render-only checks that pin the buyer-critical surfaces against
 * engine-specific layout / JS breakage. Runs under every browser
 * project declared in playwright.config.ts (chromium, firefox,
 * webkit desktop, webkit iOS, mobile Chrome). The full purchase
 * transaction stays on chromium only — this file is the surface
 * coverage net, not a state-changing flow.
 *
 * Each test must:
 *   • not depend on seed data (no specific product slugs)
 *   • not hit any network beyond the same-origin app
 *   • survive both the "catalogue empty" and "catalogue seeded"
 *     fallbacks the buyer layouts handle
 */

test.describe("cross-browser render smoke", () => {
  test("home page renders the hero + key sections", async ({ page }) => {
    await page.goto("/");
    // Hero falls back to either a real feature or "Made in India".
    await expect(page.getByText(/This week's feature|Made in India/i).first()).toBeVisible();
    // Category portals + Why haat anchor every render path.
    await expect(page.getByText("Made in India, made for the world.")).toBeVisible();
  });

  test("category landing renders filter sidebar + grid", async ({ page }) => {
    await page.goto("/c/handwoven-textiles");
    // Filter accordion or "Loosen the filters" empty state — either
    // proves the layout survived the engine.
    const filters = page.getByRole("complementary").or(page.getByText(/filters/i).first());
    await expect(filters.first()).toBeVisible();
  });

  test("cart page renders the empty state cleanly", async ({ page }) => {
    await page.goto("/cart");
    // First-paint cart shows the brand-voice empty state when no
    // cart cookie is set. Pin a substring stable across all states.
    await expect(page.getByText(/Your cart|Continue browsing|saved/i).first()).toBeVisible();
  });

  test("search renders the input + supports a query", async ({ page }) => {
    await page.goto("/search?q=shawl");
    // Either results render or "this corner is quiet" empty state.
    const headline = page.getByRole("heading").first();
    await expect(headline).toBeVisible();
  });

  test("collections index renders without crash", async ({ page }) => {
    await page.goto("/collections");
    await expect(page.getByText(/India Collections/i)).toBeVisible();
  });

  test("offline page is reachable (PWA shell pre-cache)", async ({ page }) => {
    await page.goto("/offline");
    await expect(page.getByText(/waiting for you to reconnect/i)).toBeVisible();
  });

  test("skip-to-content link is present (a11y bypass)", async ({ page }) => {
    await page.goto("/");
    // Skip link is sr-only until focused; query by name regardless.
    await expect(page.getByRole("link", { name: /Skip to content/i })).toHaveCount(1);
  });
});
