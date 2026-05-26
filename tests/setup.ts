/**
 * Vitest setup — runs before each test file.
 *  - jest-dom matchers (toBeInTheDocument, etc.)
 *  - auto-cleanup of rendered React trees after each test
 */

import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});
