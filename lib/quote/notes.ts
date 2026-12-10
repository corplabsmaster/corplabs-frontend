import {
  CUSTOM_PICK,
  QUOTE_PACKAGES,
  noteCopy,
  type EstimateKind,
  type TimelineTemplate,
} from "@/data/quote/packages";
import { buildWeeksFor, discoveryFor } from "./calc";
import { fill, rm, weeksText } from "./format";
import type { QuoteRules } from "./rules/types";

/**
 * Writes the cap note and the timeline note from the figures on the staff
 * form. Pure and free of server code: the form runs it in the browser for the
 * live preview, and the server runs it again on submit, so what is saved never
 * depends on what the browser sent as preview text.
 */

export interface Estimate {
  build: number;
  /** Set when the row was picked from a standard package; a typed row has none. */
  kind?: EstimateKind;
}

/** The kind of estimate a pick stands for. */
export function kindOfPick(pick: string): EstimateKind | undefined {
  return pick === CUSTOM_PICK ? undefined : QUOTE_PACKAGES.find((p) => p.id === pick)?.kind;
}

/** "38,000", "RM 38 000" and "38000" all read as 38000. Anything else is NaN. */
export function wholeAmount(input: string): number {
  const digits = input.replace(/[,\s]|rm/gi, "");
  return /^\d+$/.test(digits) ? Number(digits) : NaN;
}

const WEEKS_PER_MONTH = 4.345;
const months = (weeks: number) => Math.max(1, Math.round(weeks / WEEKS_PER_MONTH));

/** "8 weeks" under three months, "5 months" from there; a range reads "5 to 6 months". */
export function spanText(fromWeeks: number, toWeeks: number = fromWeeks): string {
  const inMonths = Math.max(fromWeeks, toWeeks) >= 12;
  const a = inMonths ? months(fromWeeks) : fromWeeks;
  const b = inMonths ? months(toWeeks) : toWeeks;
  const unit = (n: number) => (inMonths ? (n === 1 ? "month" : "months") : n === 1 ? "week" : "weeks");
  return a === b ? `${a} ${unit(a)}` : `${a} to ${b} ${unit(b)}`;
}

/** Build weeks are always given in weeks, as the calculator shows them. */
function weeksRange(from: number, to: number): string {
  return from === to ? weeksText(from) : `${from} to ${weeksText(to)}`;
}

/** The pilot is the row picked as one; failing that, the smallest estimate. */
function split(estimates: Estimate[]): { pilot: Estimate; larger: Estimate[] } {
  const byBuild = [...estimates].sort((a, b) => a.build - b.build);
  const pilot = byBuild.find((e) => e.kind === "pilot") ?? byBuild[0];
  return { pilot, larger: byBuild.filter((e) => e !== pilot && e.build > pilot.build) };
}

/**
 * The cap: discovery plus build, rounded up. With a pilot and something
 * larger, both are named; otherwise one sentence about the largest figure.
 * Returns null when there is no estimate to work from.
 */
export function capNoteFor(rules: QuoteRules, discoveryWeeks: number, estimates: Estimate[]): string | null {
  if (estimates.length === 0 || !(discoveryWeeks >= 1)) return null;
  const copy = noteCopy.cap;
  const fee = discoveryFor(rules, discoveryWeeks).fee;
  const cap = (list: Estimate[]) =>
    rm(Math.ceil((fee + Math.max(...list.map((e) => e.build))) / copy.roundTo) * copy.roundTo);

  const pilots = estimates.filter((e) => e.kind === "pilot");
  const rest = estimates.filter((e) => e.kind !== "pilot");
  if (pilots.length > 0 && rest.length > 0) {
    return fill(copy.pilotAndFull, { pilot: cap(pilots), full: cap(rest) });
  }
  if (pilots.length > 0) return fill(copy.pilotOnly, { pilot: cap(pilots) });
  if (rest.some((e) => e.kind === "full")) return fill(copy.fullOnly, { full: cap(rest) });
  return fill(copy.other, { full: cap(rest) });
}

/**
 * The timeline, from the discovery weeks and the build time the calculator
 * works out for each estimate. Returns null when the template needs something
 * the estimates do not have ("pilot then full system" with one estimate).
 */
export function timelineNoteFor(
  rules: QuoteRules,
  discoveryWeeks: number,
  estimates: Estimate[],
  template: TimelineTemplate
): string | null {
  if (estimates.length === 0 || !(discoveryWeeks >= 1)) return null;
  const copy = noteCopy.timeline;
  const discovery = weeksText(discoveryWeeks);
  const buildWeeks = (e: Estimate) => buildWeeksFor(rules, e.build);

  if (template === "single-build") {
    const weeks = estimates.map(buildWeeks);
    const [min, max] = [Math.min(...weeks), Math.max(...weeks)];
    return [
      fill(copy.single, {
        total: spanText(discoveryWeeks + min, discoveryWeeks + max),
        discovery,
        build: weeksRange(min, max),
      }),
      copy.closing,
    ].join(" ");
  }

  const { pilot, larger } = split(estimates);
  const pilotBuild = buildWeeks(pilot);
  const pilotReady = discoveryWeeks + pilotBuild;
  const pilotLine = fill(copy.pilot, { total: spanText(pilotReady), discovery, build: weeksText(pilotBuild) });
  if (template === "pilot-only") return [pilotLine, copy.closing].join(" ");

  if (larger.length === 0) return null;
  const weeks = larger.map(buildWeeks);
  const [min, max] = [Math.min(...weeks), Math.max(...weeks)];
  // Monthly plan: the pilot goes live, runs for the trial, then the rest is built.
  const later = (full: number) => pilotReady + copy.trialWeeks + (full - pilotBuild);
  return [
    pilotLine,
    fill(copy.full, { full: spanText(discoveryWeeks + min, discoveryWeeks + max) }),
    fill(copy.monthly, { trial: copy.trialWords, monthly: spanText(later(min), later(max)) }),
    copy.closing,
  ].join(" ");
}
