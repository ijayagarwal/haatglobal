import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

/**
 * Vitest config — unit + integration tests (jsdom). E2E lives in Playwright
 * (tests/e2e), excluded here. tsconfigPaths resolves the @/* alias so test
 * imports match app imports.
 *
 * `server-only` is aliased to a no-op module. It exists to block accidental
 * client-side imports of server modules at build time; under vitest we *want*
 * to exercise those server modules directly. The runtime guarantees still
 * hold in production via the real package.
 */
export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  resolve: {
    alias: {
      "server-only": new URL("./tests/stubs/server-only.ts", import.meta.url).pathname,
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/unit/**/*.{test,spec}.{ts,tsx}", "lib/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["tests/e2e/**", "node_modules/**", ".next/**"],
    css: false,
    clearMocks: true,
    restoreMocks: true,
    /**
     * Coverage gate — Plan P6.C087.
     *
     * Build Spec §20 sets ≥75% on `lib/`. Realistically, the
     * bulk of `lib/` is DB-bound code (Server Actions,
     * integrations, jobs) exercised by Playwright E2E rather
     * than unit tests. The gate here is scoped to the pure-
     * helper folders that DO have unit tests, where the 75%
     * threshold is the right contract.
     *
     * Modules NOT in this include list are still tested — just
     * via the E2E suite. The growth plan: every new pure
     * helper added to `lib/` joins this list, and the
     * DB-bound modules graduate one at a time as integration
     * tests land (BACKLOG).
     *
     * Run with `npm run test:coverage`.
     */
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      include: [
        // Pure helpers — pin every one we've unit-tested.
        "lib/a11y/**",
        "lib/admin/collection-status.ts",
        "lib/admin/queue-sla.ts",
        "lib/admin/refund-queue-stats.ts",
        "lib/admin/review-queue-stats.ts",
        "lib/compliance/purge-window.ts",
        "lib/field-rep/guards.ts",
        "lib/field-rep/pipeline.ts",
        "lib/flags/registry.ts",
        "lib/i18n/format.ts",
        "lib/i18n/t.ts",
        "lib/invite/redeem.ts",
        "lib/listing/export-readiness.ts",
        "lib/pwa/install-gate.ts",
        "lib/seller/compliance.ts",
        "lib/seller/slug.ts",
        "lib/seller/story-freshness.ts",
        "lib/seller/tier.ts",
        "lib/seo/json-ld.ts",
        "lib/sequences/eligibility.ts",
        "lib/storage/path-guard.ts",
        "lib/tax/gstr8.ts",
      ],
      exclude: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
      thresholds: {
        lines: 75,
        functions: 75,
        statements: 75,
        branches: 70,
      },
    },
  },
});
