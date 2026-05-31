import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright E2E config. Tests live in tests/e2e. Playwright auto-starts the
 * dev server (reusing an already-running one locally) and waits for it before
 * running.
 *
 * Browser strategy (P3.C099 — Phase 3 cross-browser smoke):
 *   • chromium  — runs every spec (primary CI target, full purchase flow).
 *   • firefox   — smokes the essential renders (home + signup) so we catch
 *                 engine-specific layout/JS breakage early on Gecko.
 *   • webkit    — same smoke set; covers Safari-shaped quirks.
 *
 * The two smoke browsers are scoped via `testMatch` to keep the run quick:
 * we're proving "the surface renders here", not re-exercising the
 * order-creation transaction across engines. The full cross-browser sweep
 * across the whole purchase flow ships with Phase 6 (P6.C041-045) once
 * `next start` replaces the dev server and parallel workers are safe.
 */
const CROSS_BROWSER_SMOKE = [/home\.spec\.ts/, /buyer-signup\.spec\.ts/];

export default defineConfig({
  testDir: "./tests/e2e",
  // Serial: the dev server compiles routes on first hit; parallel workers
  // hammering cold routes causes timeouts. Serial keeps routes warm. The Phase
  // 6 cross-browser pass runs against a production build and can parallelise.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  timeout: 60_000,
  // 10s wasn't enough for first-hit Turbopack compiles on Windows when a
  // route hasn't been warmed by an earlier test (e.g., /b2b after /).
  // 30s gives slow-filesystem boxes headroom; faster machines finish earlier.
  expect: { timeout: 30_000 },
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
    headless: true,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"] },
      testMatch: CROSS_BROWSER_SMOKE,
    },
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
      testMatch: CROSS_BROWSER_SMOKE,
    },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    // Next 16 + Turbopack cold-boot on Windows can exceed the default 120s,
    // especially after a `next build` invalidated the dev cache. As the route
    // count + DB-touching surfaces grow, the first-hit warm-up creeps up too;
    // 360s leaves headroom without masking a real hang.
    timeout: 360_000,
    reuseExistingServer: !process.env.CI,
    stdout: "ignore",
    stderr: "pipe",
  },
});
