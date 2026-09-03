import { describe, expect, it } from "vitest";
import { LIMITS } from "@/lib/founding/limits";
import { buildApplicationFilterHref, parseApplicationFilters } from "@/lib/founding/review";
import {
  APPLICANT_KINDS,
  EXPORT_EXPERIENCE,
  foundingApplicationSchema,
  normalisePhone,
  PRODUCTION_BANDS,
  REVENUE_BANDS,
} from "@/lib/founding/schema";

const VALID = {
  fullName: "Ramesh Chhipa",
  email: "Ramesh@Example.IN",
  phone: "9509612425",
  brandName: "Bagru Prints",
  applicantKind: "family_workshop",
  city: "Bagru",
  state: "Rajasthan",
  categoryPrimary: "handwoven-textiles",
  productionBand: "50_200",
  exportExperience: "never",
  productStory:
    "We hand-block print with natural dyes made from pomegranate rind and iron. Four of us work the tables; my father cut the first blocks in 1974.",
};

describe("foundingApplicationSchema", () => {
  it("accepts a minimal honest application", () => {
    const parsed = foundingApplicationSchema.safeParse(VALID);
    expect(parsed.success).toBe(true);
  });

  it("lowercases the email so duplicate detection actually works", () => {
    // The submit action looks up existing applications by email. If case
    // survived, "Ramesh@..." and "ramesh@..." would become two rows and two
    // reviewers each reading half a story.
    const parsed = foundingApplicationSchema.parse(VALID);
    expect(parsed.email).toBe("ramesh@example.in");
  });

  it("does not require GST, IEC, a website, or revenue", () => {
    // The makers this programme most wants have none of these. Requiring any
    // of them would filter out exactly the target applicant.
    const parsed = foundingApplicationSchema.safeParse(VALID);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.hasGst).toBe(false);
      expect(parsed.data.hasIec).toBe(false);
      expect(parsed.data.website).toBeUndefined();
      expect(parsed.data.revenueBand).toBeUndefined();
    }
  });

  it("accepts an Instagram handle that isn't a URL", () => {
    // Makers paste "@bagruprints" far more often than a full https URL, and
    // bouncing them for it loses the applicant.
    const parsed = foundingApplicationSchema.safeParse({
      ...VALID,
      instagram: "@bagruprints",
      website: "bagruprints.in",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects a story too short to review", () => {
    const parsed = foundingApplicationSchema.safeParse({ ...VALID, productStory: "we make bags" });
    expect(parsed.success).toBe(false);
  });

  it("rejects a phone that isn't an Indian mobile", () => {
    for (const phone of ["1234567890", "95096", "+4479460000000"]) {
      expect(foundingApplicationSchema.safeParse({ ...VALID, phone }).success).toBe(false);
    }
  });

  it("accepts +91 and bare forms alike", () => {
    expect(foundingApplicationSchema.safeParse({ ...VALID, phone: "+919509612425" }).success).toBe(
      true,
    );
  });

  it("rejects an unknown applicant kind", () => {
    expect(
      foundingApplicationSchema.safeParse({ ...VALID, applicantKind: "conglomerate" }).success,
    ).toBe(false);
  });

  it("does NOT reject a filled honeypot — it is a flag, not a verdict", () => {
    // The regression this pins. The honeypot used to be a hard schema failure,
    // and the action turned that failure into a fake { ok: true } with no row
    // written. So any browser that autofilled the hidden field — it was named
    // "companyWebsiteUrl" and labelled "Company website", which is exactly what
    // Chrome's address autofill matches — silently destroyed a real seller's
    // application while showing them a success screen.
    //
    // Validation must now pass. Whether the value means anything is a judgement
    // for a human reading the row, which only exists if we saved it.
    const parsed = foundingApplicationSchema.safeParse({
      ...VALID,
      botField: "http://spam.example",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.botField).toBe("http://spam.example");
  });

  it("accepts a submission where every optional field is the empty string", () => {
    // What a browser actually posts for untouched inputs and unselected
    // <select>s. If this fails, nobody can submit the form at all.
    const parsed = foundingApplicationSchema.safeParse({
      ...VALID,
      yearsMaking: undefined,
      teamSize: undefined,
      website: "",
      instagram: "",
      otherPlatforms: "",
      revenueBand: "",
      whyHaat: "",
      referralSource: "",
      botField: "",
    });
    expect(parsed.success).toBe(true);
  });

  it("enforces the same ceilings the form advertises", () => {
    // The form's maxLength attributes read from LIMITS, and so does the
    // schema. A counter that promises room the server refuses is a trap.
    expect(
      foundingApplicationSchema.safeParse({
        ...VALID,
        productStory: "x".repeat(LIMITS.productStory.max + 1),
      }).success,
    ).toBe(false);
    expect(
      foundingApplicationSchema.safeParse({
        ...VALID,
        productStory: "x".repeat(LIMITS.productStory.max),
      }).success,
    ).toBe(true);
    expect(
      foundingApplicationSchema.safeParse({
        ...VALID,
        fullName: "x".repeat(LIMITS.fullName.max + 1),
      }).success,
    ).toBe(false);
  });
});

describe("normalisePhone", () => {
  it("strips +91 so one number cannot occupy two rows", () => {
    expect(normalisePhone("+919509612425")).toBe("9509612425");
    expect(normalisePhone(" 9509612425 ")).toBe("9509612425");
  });
});

describe("option lists match the schema", () => {
  // A select whose options disagree with its validator rejects a value it
  // just offered. These lists feed both, so they must stay in step.
  it.each([
    ["applicantKind", APPLICANT_KINDS],
    ["productionBand", PRODUCTION_BANDS],
    ["exportExperience", EXPORT_EXPERIENCE],
  ] as const)("every %s option validates", (field, options) => {
    for (const o of options) {
      const parsed = foundingApplicationSchema.safeParse({ ...VALID, [field]: o.value });
      expect(parsed.success, `${field}=${o.value} should validate`).toBe(true);
    }
  });

  it("every revenue band validates", () => {
    for (const o of REVENUE_BANDS) {
      expect(foundingApplicationSchema.safeParse({ ...VALID, revenueBand: o.value }).success).toBe(
        true,
      );
    }
  });
});

describe("application review filters", () => {
  it("defaults to longest-waiting, because that applicant is owed an answer", () => {
    expect(parseApplicationFilters({}).sort).toBe("oldest");
  });

  it("falls back to neutral on junk", () => {
    expect(parseApplicationFilters({ status: "../../etc/passwd" }).status).toBe("all");
    expect(parseApplicationFilters({ ready: ["a", "b"] }).ready).toBe("any");
  });

  it("composes a status filter with a readiness cut", () => {
    const current = parseApplicationFilters({ status: "shortlisted" });
    const href = buildApplicationFilterHref(current, "", "ready", "sample_ready");
    const params = new URLSearchParams(href.split("?")[1]);
    expect(params.get("status")).toBe("shortlisted");
    expect(params.get("ready")).toBe("sample_ready");
  });

  it("toggles the active chip off", () => {
    const current = parseApplicationFilters({ status: "selected" });
    expect(buildApplicationFilterHref(current, "", "status", "selected")).toBe(
      "/admin/first-hundred",
    );
  });
});
