/**
 * Pricing rules for the client quote calculator.
 *
 * A quote stores a JSON snapshot of the rules it was created with and computes
 * only from that snapshot, so a sent quote never changes. Everything here must
 * therefore stay plain JSON: numbers, strings, arrays and objects.
 */
export interface QuoteRules {
  /** Matches the file name (v1.ts → 1) and the copy module in data/quote/. */
  version: number;
  /** Discovery is a fixed fee priced by its length, never by the build. */
  discovery: {
    /** RM a week. */
    weeklyRate: number;
    /** RM, the fee for one week. */
    minFee: number;
    /** The longest discovery the calculator shows, in weeks. */
    maxWeeks: number;
  };
  /** Minimum term of the monthly plan, and the months the price is spread over. */
  termMonths: number;
  /** Minimum for support and for the running line, RM a month. */
  running: number;
  /** Support and the running line are this share of the build cost a year. */
  supportRate: number;
  /** Option 2 adds this share of the build cost. */
  ownership: number;
  /** Figures are rounded to the nearest multiple of this, in RM. */
  round: number;
  minBuild: number;
  maxBuild: number;
  /** Share of line A that carries on after the term. */
  afterTermShare: number;
  /** Share of the price still payable once the term is over. */
  buyoutFloor: number;
  /** Build cost in RM against build time in weeks, ascending. */
  buildPace: [build: number, weeks: number][];
  /** Monthly plan: months of fee paid at signing. */
  depositMonths: number;
  /** Training and extra support, RM an hour. */
  hourly: number;
  /** Support hours included each month. */
  supportHours: number;
  /** The worked example in the questions. */
  example: { discoveryWeeks: number; build: number; extra: number; month: number };
}
