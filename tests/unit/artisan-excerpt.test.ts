import { describe, expect, it } from "vitest";
import { ARTISAN_EXCERPT_MAX, makeArtisanExcerpt } from "@/lib/buyer/artisan-excerpt";

describe("makeArtisanExcerpt", () => {
  it("returns null for null or empty bios", () => {
    expect(makeArtisanExcerpt(null)).toBeNull();
    expect(makeArtisanExcerpt("")).toBeNull();
    expect(makeArtisanExcerpt("   \n\t ")).toBeNull();
  });

  it("returns the bio verbatim when it fits the window", () => {
    const short = "Three generations of weavers on a jacquard loom in Mubarakpur.";
    expect(makeArtisanExcerpt(short)).toBe(short);
  });

  it("respects exactly-at-cap", () => {
    const at = "x".repeat(ARTISAN_EXCERPT_MAX);
    expect(makeArtisanExcerpt(at)).toBe(at);
  });

  it("cuts on the last sentence boundary inside the window when it's past 200 chars", () => {
    // 250 chars + a sentence stop, then more content past the cap.
    const intro =
      "Three generations of weavers have worked this loom in Mubarakpur, a hamlet outside Varanasi. Every motif we weave was first drawn by my grandfather, who learned from his father before him. We share thread, advice, and the occasional cup of chai.";
    const tail =
      " A weaver from down the lane drops by most weeks to look in on a tricky setup, and we drop by his when his cousin is over.";
    const result = makeArtisanExcerpt(intro + tail);
    expect(result).not.toBeNull();
    expect(result?.length).toBeLessThanOrEqual(ARTISAN_EXCERPT_MAX + 1);
    expect(result?.endsWith("…")).toBe(true);
    // Last sentence we kept ends with "chai." or similar — never mid-word.
    expect(result?.includes("chai")).toBe(true);
  });

  it("hard-cuts with an ellipsis when no sentence boundary sits past char 200", () => {
    const longSentence =
      "this is a single very long sentence with no full stops anywhere in the first three hundred and twenty characters so the truncator must fall back to the hard ellipsis cut at the configured maximum length to keep the artisan card honest and predictable in width without any sentence boundary appearing anywhere near the boundary we chose";
    const result = makeArtisanExcerpt(longSentence);
    expect(result).not.toBeNull();
    expect(result?.endsWith("…")).toBe(true);
    expect(result?.length).toBe(ARTISAN_EXCERPT_MAX + 1);
  });

  it("trims whitespace before the trailing ellipsis", () => {
    const bio = `${"x".repeat(150)}.   ${"y".repeat(200)}`;
    const result = makeArtisanExcerpt(bio);
    expect(result).not.toBeNull();
    expect(result?.includes(" …")).toBe(false);
  });
});
