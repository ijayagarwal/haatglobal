import { expect, test } from "@playwright/test";

test.describe("buyer home", () => {
  test("renders the editorial hero + sections", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Stories woven by hand." })).toBeVisible();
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
