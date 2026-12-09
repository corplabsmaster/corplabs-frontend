import type { QuoteRules } from "./types";

/**
 * Rules version 1. NEVER edit this file once a quote has been sent: quotes
 * carry their own snapshot, but the tests pin these figures to the reference
 * calculator (docs/reference/fee-calculator.html). New rules go in v2.ts.
 */
export const RULES_V1: QuoteRules = {
  version: 1,
  discovery: { weeklyRate: 4000, minFee: 5000, maxWeeks: 12 },
  termMonths: 36,
  running: 1500,
  supportRate: 0.15,
  ownership: 0.3,
  round: 100,
  minBuild: 30000,
  maxBuild: 288000,
  afterTermShare: 0.5,
  buyoutFloor: 0.5,
  buildPace: [
    [30000, 4],
    [38000, 5],
    [128000, 18],
    [198000, 22],
    [288000, 32],
  ],
  depositMonths: 3,
  hourly: 180,
  supportHours: 8,
  example: { discoveryWeeks: 1, build: 30000, extra: 18000, month: 13 },
};
