/**
 * GI Registry URL helper — Plan P5.C095.
 *
 * Pins the URL shape the GI Tag popover sends buyers to. The
 * IP India portal is a federal site; we never want a malformed
 * link tarnishing trust at the click.
 */

import { describe, expect, it } from "vitest";
import { giRegistryUrl } from "@/lib/listing/gi-registry";

describe("giRegistryUrl", () => {
  it("returns the base portal when no region is given", () => {
    expect(giRegistryUrl(null)).toBe("https://search.ipindia.gov.in/GIRPublic/");
    expect(giRegistryUrl(undefined)).toBe("https://search.ipindia.gov.in/GIRPublic/");
    expect(giRegistryUrl("")).toBe("https://search.ipindia.gov.in/GIRPublic/");
    expect(giRegistryUrl("   ")).toBe("https://search.ipindia.gov.in/GIRPublic/");
  });

  it("URL-encodes a single-word region", () => {
    expect(giRegistryUrl("Pashmina")).toBe(
      "https://search.ipindia.gov.in/GIRPublic/Application/Search?keyword=Pashmina",
    );
  });

  it("URL-encodes a multi-word region with spaces", () => {
    expect(giRegistryUrl("Kashmir Pashmina")).toContain("keyword=Kashmir%20Pashmina");
  });

  it("URL-encodes characters that need escaping (& etc.)", () => {
    const url = giRegistryUrl("R&R weave");
    expect(url).toContain("R%26R");
    expect(url).not.toContain("R&R");
  });

  it("trims whitespace before encoding", () => {
    expect(giRegistryUrl("  Banarasi silk  ")).toContain("keyword=Banarasi%20silk");
  });
});
