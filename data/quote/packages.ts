/**
 * What the staff form offers to pick instead of type: the standard build
 * estimates, and the sentences the cap note and the timeline note are built
 * from. The sentences follow the sample quote in data/quote/sample.ts.
 *
 * Changing anything here affects new quotes only. A quote stores the finished
 * text of both notes, so one that has been created never changes.
 */

/** "pilot": a first, small phase. "full": the whole system. */
export type EstimateKind = "pilot" | "full";

export interface QuotePackage {
  id: string;
  label: string;
  /** Build price in RM, before discovery. */
  build: number;
  kind: EstimateKind;
}

export const QUOTE_PACKAGES: QuotePackage[] = [
  { id: "pilot", label: "Pilot", build: 38000, kind: "pilot" },
  { id: "full-low", label: "Full system, low", build: 128000, kind: "full" },
  { id: "full-high", label: "Full system, high", build: 198000, kind: "full" },
];

/** The pick that keeps a row free to type. */
export const CUSTOM_PICK = "custom";

/** The rows a new form starts with. */
export const DEFAULT_PICKS = ["pilot", "full-low", "full-high"];

export const TIMELINE_TEMPLATES = ["pilot-then-full", "pilot-only", "single-build"] as const;
export type TimelineTemplate = (typeof TIMELINE_TEMPLATES)[number];
export const DEFAULT_TIMELINE_TEMPLATE: TimelineTemplate = "pilot-then-full";

export const noteCopy = {
  cap: {
    /** A cap is rounded up to the next multiple of this, in RM. */
    roundTo: 1000,
    pilotAndFull:
      "For the scope in our estimate, the pilot stays at {pilot} and the full system will not exceed {full}, discovery included.",
    pilotOnly: "For the scope in our estimate, the pilot stays at {pilot}, discovery included.",
    fullOnly: "For the scope in our estimate, the full system will not exceed {full}, discovery included.",
    /** One or more estimates that are neither a standard pilot nor a standard full system. */
    other: "For the scope in our estimate, the price will not exceed {full}, discovery included.",
  },
  timeline: {
    /** Under the monthly plan the remaining modules start after this long in use. */
    trialWeeks: 13,
    trialWords: "three months",
    pilot: "The pilot takes about {total}: {discovery} of discovery and {build} of build.",
    full: "Under options 1 and 2 the full system can be ready in about {full}, if the remaining modules are built while you trial the pilot.",
    monthly: "Under the monthly plan they start after {trial} of use, so allow {monthly}.",
    single: "The system can be ready in about {total}: {discovery} of discovery and {build} of build.",
    closing: "These timings cover building and testing. Rolling the system out to your whole team comes after.",
  },
};
