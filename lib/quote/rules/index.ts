import type { QuoteRules } from "./types";
import { RULES_V1 } from "./v1";

export type { QuoteRules } from "./types";

/** The rules a NEW quote is created with. Existing quotes keep their snapshot. */
export const CURRENT_RULES: QuoteRules = RULES_V1;

/** A deep copy safe to store as a quote's snapshot. */
export function snapshotRules(rules: QuoteRules = CURRENT_RULES): QuoteRules {
  return JSON.parse(JSON.stringify(rules)) as QuoteRules;
}
