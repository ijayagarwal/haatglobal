import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n/t";

describe("t()", () => {
  it("resolves a dot-path key", () => {
    expect(t("common.bringThisHome")).toBe("Bring this home");
  });

  it("interpolates {braces}", () => {
    expect(t("seller.onboarding.stepOf", { current: 3, total: 5 })).toBe("Step 3 of 5");
  });

  it("throws in dev on a missing key", () => {
    // @ts-expect-error — intentionally invalid key to prove the dev guard
    expect(() => t("nope.not.a.key")).toThrow(/Missing translation key/);
  });
});
