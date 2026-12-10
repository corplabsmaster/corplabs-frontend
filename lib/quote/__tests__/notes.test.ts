import { describe, expect, it } from "vitest";
import { QUOTE_PACKAGES } from "@/data/quote/packages";
import { SAMPLE_QUOTE } from "@/data/quote/sample";
import { capNoteFor, kindOfPick, spanText, timelineNoteFor, wholeAmount, type Estimate } from "@/lib/quote/notes";
import { RULES_V1 } from "@/lib/quote/rules/v1";

const [PILOT, LOW, HIGH]: Estimate[] = QUOTE_PACKAGES.map((p) => ({ build: p.build, kind: p.kind }));
const custom = (build: number): Estimate => ({ build });

describe("standard packages", () => {
  it("are the three estimates of the sample quote", () => {
    expect(QUOTE_PACKAGES.map((p) => ({ label: p.label, build: p.build }))).toEqual(SAMPLE_QUOTE.presets);
    expect(kindOfPick("pilot")).toBe("pilot");
    expect(kindOfPick("full-high")).toBe("full");
    expect(kindOfPick("custom")).toBeUndefined();
    expect(kindOfPick("")).toBeUndefined();
  });
});

describe("generated cap note", () => {
  const cap = (weeks: number, ...e: Estimate[]) => capNoteFor(RULES_V1, weeks, e);

  it("reproduces the sample quote's sentence from its figures", () => {
    expect(cap(3, PILOT, LOW, HIGH)).toBe(SAMPLE_QUOTE.capNote);
  });

  it("names the pilot and the largest other estimate", () => {
    expect(cap(3, PILOT, LOW)).toBe(
      "For the scope in our estimate, the pilot stays at RM 50,000 and the full system will not exceed RM 140,000, discovery included."
    );
    // A typed row next to a pilot is the full system.
    expect(cap(2, PILOT, custom(90000))).toBe(
      "For the scope in our estimate, the pilot stays at RM 46,000 and the full system will not exceed RM 98,000, discovery included."
    );
  });

  it("works with a single estimate of each kind", () => {
    expect(cap(3, PILOT)).toBe("For the scope in our estimate, the pilot stays at RM 50,000, discovery included.");
    expect(cap(3, HIGH)).toBe(
      "For the scope in our estimate, the full system will not exceed RM 210,000, discovery included."
    );
    expect(cap(3, custom(75000))).toBe(
      "For the scope in our estimate, the price will not exceed RM 87,000, discovery included."
    );
    expect(cap(3, LOW, HIGH)).toBe(
      "For the scope in our estimate, the full system will not exceed RM 210,000, discovery included."
    );
  });

  it("uses the discovery fee, including its minimum, and rounds up to RM 1,000", () => {
    // One week is the RM 5,000 minimum, not RM 4,000.
    expect(cap(1, custom(30000))).toContain("RM 35,000");
    // 12,000 + 75,250 = 87,250, which rounds up.
    expect(cap(3, custom(75250))).toContain("RM 88,000");
    expect(cap(3, custom(75000))).toContain("RM 87,000");
  });

  it("has nothing to say without an estimate or a discovery length", () => {
    expect(cap(3)).toBeNull();
    expect(cap(NaN, PILOT)).toBeNull();
  });
});

describe("generated timeline note", () => {
  const timeline = (weeks: number, template: Parameters<typeof timelineNoteFor>[3], ...e: Estimate[]) =>
    timelineNoteFor(RULES_V1, weeks, e, template);

  it("reproduces the sample quote's paragraph, monthly plan included", () => {
    expect(timeline(3, "pilot-then-full", PILOT, LOW, HIGH)).toBe(SAMPLE_QUOTE.timelineNote);
  });

  it("pilot then full system with one larger estimate gives single figures", () => {
    expect(timeline(3, "pilot-then-full", PILOT, LOW)).toBe(
      "The pilot takes about 8 weeks: 3 weeks of discovery and 5 weeks of build. Under options 1 and 2 the full system can be ready in about 5 months, if the remaining modules are built while you trial the pilot. Under the monthly plan they start after three months of use, so allow 8 months. These timings cover building and testing. Rolling the system out to your whole team comes after."
    );
  });

  it("pilot then full system needs something larger than the pilot", () => {
    expect(timeline(3, "pilot-then-full", PILOT)).toBeNull();
    expect(timeline(3, "pilot-then-full", custom(60000), custom(60000))).toBeNull();
    // Without a picked pilot, the smallest estimate is the pilot.
    expect(timeline(2, "pilot-then-full", custom(30000), custom(128000))).toContain(
      "The pilot takes about 6 weeks: 2 weeks of discovery and 4 weeks of build."
    );
  });

  it("pilot only", () => {
    expect(timeline(1, "pilot-only", PILOT, HIGH)).toBe(
      "The pilot takes about 6 weeks: 1 week of discovery and 5 weeks of build. These timings cover building and testing. Rolling the system out to your whole team comes after."
    );
  });

  it("single build, for one estimate or a range", () => {
    expect(timeline(3, "single-build", LOW)).toBe(
      "The system can be ready in about 5 months: 3 weeks of discovery and 18 weeks of build. These timings cover building and testing. Rolling the system out to your whole team comes after."
    );
    expect(timeline(3, "single-build", LOW, HIGH)).toContain(
      "in about 5 to 6 months: 3 weeks of discovery and 18 to 22 weeks of build."
    );
    expect(timeline(2, "single-build", custom(30000))).toContain("in about 6 weeks: 2 weeks of discovery and 4 weeks of build.");
  });

  it("has nothing to say without an estimate", () => {
    expect(timeline(3, "single-build")).toBeNull();
  });
});

describe("helpers", () => {
  it("words a span in weeks under three months and in months from there", () => {
    expect(spanText(1)).toBe("1 week");
    expect(spanText(8)).toBe("8 weeks");
    expect(spanText(8, 11)).toBe("8 to 11 weeks");
    expect(spanText(21, 25)).toBe("5 to 6 months");
    expect(spanText(13)).toBe("3 months");
  });

  it("reads amounts the way staff type them", () => {
    expect(wholeAmount("RM 38,000")).toBe(38000);
    expect(wholeAmount("38 000")).toBe(38000);
    expect(wholeAmount("38k")).toBeNaN();
    expect(wholeAmount("")).toBeNaN();
  });
});
