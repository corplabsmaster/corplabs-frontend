import { describe, expect, it } from "vitest";
import { buildWeeksFor, calc, discoveryFor, stagedFee } from "@/lib/quote/calc";
import { snapshotRules } from "@/lib/quote/rules";
import type { QuoteRules } from "@/lib/quote/rules";
import { RULES_V1 } from "@/lib/quote/rules/v1";

/** The acceptance rows: figures must match docs/reference/fee-calculator.html. */
const ROWS = [
  // weeks, build, price, monthly, after 36, at signing, own the code, ready in
  [1, 30000, 35000, 2500, 2000, 7500, 44000, 5],
  [3, 38000, 50000, 2900, 2200, 8700, 61400, 8],
  [8, 38000, 70000, 3400, 2500, 10200, 81400, 13],
  [3, 128000, 140000, 5500, 3500, 16500, 178400, 21],
  [3, 198000, 210000, 8300, 5400, 24900, 269400, 25],
] as const;

describe("quote calc, rules v1", () => {
  it.each(ROWS)(
    "%i weeks, RM %i build",
    (weeks, build, price, fee, feeAfter, deposit, own, readyWeeks) => {
      const c = calc(RULES_V1, build, discoveryFor(RULES_V1, weeks));
      expect({
        price: c.price,
        fee: c.fee,
        feeAfter: c.feeAfter,
        deposit: c.deposit,
        own: c.own,
        readyWeeks: c.readyWeeks,
      }).toEqual({ price, fee, feeAfter, deposit, own, readyWeeks });
    }
  );

  it("build time follows the pace table, at and between its points", () => {
    for (const [build, weeks] of RULES_V1.buildPace) {
      expect(buildWeeksFor(RULES_V1, build)).toBe(weeks);
    }
    expect(buildWeeksFor(RULES_V1, 10000)).toBe(4);
    expect(buildWeeksFor(RULES_V1, 83000)).toBe(12); // halfway from 5 to 18, rounded
    expect(buildWeeksFor(RULES_V1, 999999)).toBe(32);
  });

  it("buy-out falls from the full price to the floor over the term", () => {
    const c = calc(RULES_V1, 38000, discoveryFor(RULES_V1, 3));
    expect([0, 12, 24, 36, 60].map(c.buyout)).toEqual([50000, 41700, 33300, 25000, 25000]);
  });

  it("budget by year and totals", () => {
    const c = calc(RULES_V1, 38000, discoveryFor(RULES_V1, 3));
    expect([1, 2, 3, 4, 5].map(c.planYear)).toEqual([34800, 34800, 34800, 26400, 26400]);
    expect(c.plan(36)).toBe(104400);
    expect(c.licenceTotal(36)).toBe(104000);
    expect(c.ownTotal(60)).toBe(151400);
    expect(c.lineA + c.run).toBe(c.fee);
  });

  it("the staged example in the questions", () => {
    const ex = RULES_V1.example;
    const first = discoveryFor(RULES_V1, ex.discoveryWeeks).fee + ex.build;
    const lines = [
      { price: first, build: ex.build, start: 1 },
      { price: ex.extra, build: ex.extra, start: ex.month },
    ];
    expect([1, 13, 37, 49].map((m) => stagedFee(RULES_V1, lines, m))).toEqual([
      2500, 3000, 2500, 2200,
    ]);
  });

  it("a quote keeps its figures when the current rules move on", () => {
    const snapshot = snapshotRules(RULES_V1);
    // What a later rules version might change.
    const v2: QuoteRules = { ...RULES_V1, version: 2, running: 2000, ownership: 0.4 };
    const stored = JSON.parse(JSON.stringify(snapshot)) as QuoteRules;
    const before = calc(snapshot, 38000, discoveryFor(snapshot, 3));
    const after = calc(stored, 38000, discoveryFor(stored, 3));
    expect(after.fee).toBe(before.fee);
    expect(after.own).toBe(61400);
    expect(calc(v2, 38000, discoveryFor(v2, 3)).own).not.toBe(61400);
    expect(snapshot).not.toBe(RULES_V1);
  });
});
