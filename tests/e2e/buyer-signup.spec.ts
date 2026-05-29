import { expect, test } from "@playwright/test";

test.describe("buyer signup", () => {
  test("renders the signup form", async ({ page }) => {
    await page.goto("/signup");
    await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Continue with Google/ })).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
  });

  test("shows a validation error for a weak password (no account created)", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Name").fill("Test Buyer");
    await page.getByLabel("Email").fill(`pw.test.${Date.now()}@ganges.world`);
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Create account" }).click();
    // Zod rejects (min length) before any Supabase call — no user created.
    await expect(page.getByText("Use at least 8 characters")).toBeVisible();
  });

  test("links to sign in", async ({ page }) => {
    await page.goto("/signup");
    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });
});
