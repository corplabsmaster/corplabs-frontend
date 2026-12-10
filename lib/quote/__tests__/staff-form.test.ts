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
  capNoteManual: "yes",
  capNote: "Cap.",
  timelineNoteManual: "yes",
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

  it("writes both notes from the figures unless staff chose to edit them", () => {
    const picked = {
      capNoteManual: "",
      timelineNoteManual: "",
      // Whatever the browser sent as text is ignored.
      capNote: "Typed in the browser.",
      timelineNote: "Typed in the browser.",
      presetPick0: "pilot",
      presetPick1: "full-low",
      timelineTemplate: "pilot-then-full",
    };
    const result = parse(picked);
    expect(result.ok && result.value.capNote).toBe(
      "For the scope in our estimate, the pilot stays at RM 50,000 and the full system will not exceed RM 140,000, discovery included."
    );
    expect(result.ok && result.value.timelineNote).toMatch(
      /^The pilot takes about 8 weeks: 3 weeks of discovery and 5 weeks of build\. Under options 1 and 2 the full system can be ready in about 5 months/
    );

    // One note generated, the other typed.
    const mixed = parse({ ...picked, timelineNoteManual: "yes", timelineNote: " By hand. " });
    expect(mixed.ok && mixed.value.timelineNote).toBe("By hand.");
    expect(mixed.ok && mixed.value.capNote).toContain("RM 140,000");

    // An edited label or amount on a picked row still counts as that pick.
    const edited = parse({ ...picked, presetBuild0: "41,500", timelineTemplate: "pilot-only" });
    expect(edited.ok && edited.value.capNote).toContain("the pilot stays at RM 54,000");
    expect(edited.ok && edited.value.timelineNote).toMatch(/^The pilot takes about 9 weeks/);

    // No template picked: the default.
    expect(parse({ ...picked, timelineTemplate: "" }).ok).toBe(true);
  });

  it("a single custom estimate gets both notes", () => {
    const result = parse({
      capNoteManual: "",
      timelineNoteManual: "",
      presetPick0: "custom",
      presetLabel0: "Phase 1",
      presetBuild0: "75000",
      presetLabel1: "",
      presetBuild1: "",
      timelineTemplate: "single-build",
    });
    expect(result.ok && result.value.capNote).toBe(
      "For the scope in our estimate, the price will not exceed RM 87,000, discovery included."
    );
    expect(result.ok && result.value.timelineNote).toMatch(/^The system can be ready in about 3 months: 3 weeks of discovery and 10 weeks of build\./);
  });

  it("refuses a template the estimates cannot fill, and a manual note left empty", () => {
    const one = { capNoteManual: "", timelineNoteManual: "", presetLabel1: "", presetBuild1: "" };
    expect(errorsOf({ ...one, timelineTemplate: "pilot-then-full" })).toEqual({ timelineNote: "template" });
    expect(errorsOf({ ...one, timelineTemplate: "nonsense" })).toEqual({ timelineNote: "template" });
    expect(errorsOf({ capNote: "" })).toEqual({ capNote: "required" });
    // A broken estimate is reported on its own, without a second error about the notes.
    expect(errorsOf({ ...one, presetBuild0: "29000" })).toEqual({ presets: "range" });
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
