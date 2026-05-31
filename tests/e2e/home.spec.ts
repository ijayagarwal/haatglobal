import { expect, test } from "@playwright/test";

test.describe("buyer home", () => {
  test("renders the editorial hero + sections", async ({ page }) => {
    await page.goto("/");
    // The hero is now data-driven (P3.C076 — featured product OR fallback).
    // Either way one of these two kicker labels is present.
    await expect(page.getByText(/This week's feature|Made in India/i).first()).toBeVisible();
    // CategoryPortals + WhyHaat anchor the page regardless of catalogue state.
    await expect(page.getByText("Made in India, made for the world.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Every seller verified" })).toBeVisible();
  });

  test("nav links to the B2B surface", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Business" }).first().click();
    await expect(page).toHaveURL(/\/b2b$/);
    await expect(page.getByText("haat trade").first()).toBeVisible();
  });
});
