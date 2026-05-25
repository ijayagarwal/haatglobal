/**
 * haat / utils
 *
 * Shared utilities. Currently just `cn()` for className composition; grows
 * over time but stays small (no kitchen sink — utilities earn their place).
 */

import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * `cn()` — compose Tailwind classNames intelligently.
 *
 * - `clsx` handles conditionals, arrays, falsy values.
 * - `twMerge` resolves conflicts when later classes should win
 *   (e.g. cn("px-4", "px-6") → "px-6", not "px-4 px-6").
 *
 * Use this everywhere a className is composed at runtime.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
