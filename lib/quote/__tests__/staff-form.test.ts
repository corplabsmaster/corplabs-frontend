import { describe, expect, it } from "vitest";
import { RULES_V1 } from "@/lib/quote/rules/v1";
import { parseQuoteForm, parseStaffEmails, parseTrainingRows, quoteStatus, trainingRowsText } from "@/lib/quote/staff";

const VALID: Record<string, string> = {
  clientName: " Acme Sdn Bhd ",
  project: "Field App",
  viewerEmails: "Ana@Acme.test, ben@acme.test\nana@acme.test",
  discoveryWeeks: "3",
  presetLabel0: "Pilot",
  presetBuild0: "RM 38,000",
  presetLabel1: "Full system",
  presetBuild1: "128000",
  capNote: "Cap.",
  timelineNote: "Timeline.",
  accessDays: "",
};
const parse = (over: Record<string, string> = {}) => {
  const fields = { ...VALID, ...over };
  return parseQuoteForm((name) => fields[name] ?? "", RULES_V1);
};
const errorsOf = (over: Record<string, string>) => {
  const result = parse(over);
  return result.ok ? {} : result.errors;
};

describe("staff quote form", () => {
  it("accepts a filled form and tidies it", () => {
    const result = parse();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      clientName: "Acme Sdn Bhd",
      viewerEmails: ["ana@acme.test", "ben@acme.test"],
      discoveryWeeks: 3,
      accessDays: 3,
      presets: [
        { label: "Pilot", build: 38000 },
        { label: "Full system", build: 128000 },
      ],
      copyOverrides: {},
    });
  });

  it("reports each problem against its field", () => {
    expect(errorsOf({ clientName: "" })).toEqual({ clientName: "required" });
    expect(errorsOf({ viewerEmails: "" })).toEqual({ viewerEmails: "required" });
    expect(errorsOf({ viewerEmails: "ana@acme.test, nope" })).toEqual({ viewerEmails: "email" });
    expect(errorsOf({ discoveryWeeks: "13" })).toEqual({ discoveryWeeks: "range" });
    expect(errorsOf({ discoveryWeeks: "2.5" })).toEqual({ discoveryWeeks: "range" });
    expect(errorsOf({ accessDays: "0" })).toEqual({ accessDays: "range" });
    expect(errorsOf({ presetBuild0: "29000" })).toEqual({ presets: "range" });
    expect(errorsOf({ presetLabel1: "" })).toEqual({ presets: "label" });
    expect(errorsOf({ presetLabel0: "", presetBuild0: "", presetLabel1: "", presetBuild1: "" })).toEqual({
      presets: "required",
    });
    expect(errorsOf({ trainingRows: "Only a title" })).toEqual({ trainingRows: "format" });
  });

  it("reads per-quote wording", () => {
    const result = parse({
      monthlyIncludes: "Ten users.",
      trainingRows: "Extra session | Up to 2 hours | 2\nData load | Your records | Quoted\nKick-off | One session | included",
    });
    expect(result.ok && result.value.copyOverrides).toEqual({
      monthlyIncludes: "Ten users.",
      trainingRows: [
        { title: "Extra session", detail: "Up to 2 hours", price: { hours: 2 } },
        { title: "Data load", detail: "Your records", price: "quoted" },
        { title: "Kick-off", detail: "One session", price: "included" },
      ],
    });
  });

  it("training rows survive a round trip through the text box", () => {
    const rows = parseTrainingRows("A | b | 4 hours\nC | d | quoted")!;
    expect(parseTrainingRows(trainingRowsText(rows))).toEqual(rows);
  });

  it("reads the staff allowlist", () => {
    expect([...parseStaffEmails(" A@x.test,b@x.test  nope ;c@x.test")]).toEqual(["a@x.test", "b@x.test", "c@x.test"]);
    expect(parseStaffEmails(undefined).size).toBe(0);
  });

  it("names a quote's state", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    const started = new Date("2026-12-08T00:00:00Z");
    expect(quoteStatus({ accessStartedAt: null, expiresAt: null }, now)).toBe("unopened");
    expect(quoteStatus({ accessStartedAt: started, expiresAt: new Date("2026-12-11T00:00:00Z") }, now)).toBe("open");
    expect(quoteStatus({ accessStartedAt: started, expiresAt: new Date("2026-12-09T00:00:00Z") }, now)).toBe("expired");
  });
});
