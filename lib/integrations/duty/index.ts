import { MockDutyProvider } from "./mock";
import type { DutyProvider } from "./types";

/**
 * Factory — returns the DutyProvider chosen by env. `DUTY_PROVIDER=real`
 * (Zonos / EasyShip) isn't wired yet; we throw loudly so a prod misconfig
 * doesn't silently quote dev rates.
 */

let singleton: DutyProvider | null = null;

export function getDutyProvider(): DutyProvider {
  if (singleton) return singleton;
  const choice = process.env.DUTY_PROVIDER ?? "mock";
  if (choice === "real") {
    throw new Error(
      "DUTY_PROVIDER=real is not yet implemented. Set DUTY_PROVIDER=mock or wire a real provider in lib/integrations/duty/.",
    );
  }
  singleton = new MockDutyProvider();
  return singleton;
}

export type { DutyInput, DutyProvider, DutyQuote } from "./types";
