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
  },
});
