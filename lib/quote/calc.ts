import type { QuoteRules } from "./rules/types";

/**
 * The quote arithmetic, ported from docs/reference/fee-calculator.html.
 *
 * Every function takes the rules as its first argument and holds no figures of
 * its own, so a quote always computes from the snapshot it was created with —
 * and so this module, which ships to the browser, carries formulas only.
 */

export interface Discovery {
  weeks: number;
  fee: number;
}

export function roundRM(rules: QuoteRules, n: number): number {
  return Math.round(n / rules.round) * rules.round;
}

export function discoveryFor(rules: QuoteRules, weeks: number): Discovery {
  const d = rules.discovery;
  return { weeks, fee: Math.max(d.minFee, d.weeklyRate * weeks) };
}

export function supportFor(rules: QuoteRules, build: number): number {
  return Math.max(rules.running, roundRM(rules, (build * rules.supportRate) / 12));
}

export function buildWeeksFor(rules: QuoteRules, build: number): number {
  const p = rules.buildPace;
  if (build <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) {
    if (build <= p[i][0]) {
      const [b0, w0] = p[i - 1];
      const [b1, w1] = p[i];
      return Math.round(w0 + ((build - b0) / (b1 - b0)) * (w1 - w0));
    }
  }
  return p[p.length - 1][1];
}

export function clampBuild(rules: QuoteRules, n: number): number {
  return Math.min(rules.maxBuild, Math.max(rules.minBuild, n));
}

export function clampWeeks(rules: QuoteRules, n: number): number {
  return Math.min(rules.discovery.maxWeeks, Math.max(1, Math.round(n)));
}

/** build: the estimated build price. discovery: fixed before the build is known. */
export function calc(rules: QuoteRules, build: number, discovery: Discovery) {
  const T = rules.termMonths;
  const price = discovery.fee + build;
  const perMonth = price / T;
  const run = supportFor(rules, build);
  const fee = roundRM(rules, perMonth + run);
  const feeAfter = roundRM(rules, perMonth * rules.afterTermShare + run);
  const own = roundRM(rules, price + build * rules.ownership);
  const buildWeeks = buildWeeksFor(rules, build);
  const plan = (m: number) => fee * Math.min(m, T) + feeAfter * Math.max(0, m - T);
  return {
    price,
    build,
    discovery,
    fee,
    run,
    atMinimum: run === rules.running,
    lineA: fee - run,
    feeAfter,
    useLine: feeAfter - run,
    own,
    buildWeeks,
    readyWeeks: discovery.weeks + buildWeeks,
    deposit: fee * rules.depositMonths,
    supportYear: 12 * run,
    plan,
    planYear: (y: number) => plan(12 * y) - plan(12 * (y - 1)),
    licenceTotal: (m: number) => price + run * m,
    ownTotal: (m: number) => own + run * m,
    buyout: (m: number) =>
      roundRM(rules, price * (1 - ((1 - rules.buyoutFloor) * Math.min(m, T)) / T)),
  };
}

export type QuoteFigures = ReturnType<typeof calc>;

export interface StagedLine {
  price: number;
  build: number;
  /** Month the line goes live; months count from 1. */
  start: number;
}

/** Monthly fee in a given month when phases go live at different times. */
export function stagedFee(rules: QuoteRules, lines: StagedLine[], month: number): number {
  let line = 0;
  let liveBuild = 0;
  for (const l of lines) {
    if (month < l.start) continue;
    const per = l.price / rules.termMonths;
    liveBuild += l.build;
    line += month < l.start + rules.termMonths ? per : per * rules.afterTermShare;
  }
  return roundRM(rules, line + supportFor(rules, liveBuild));
}
