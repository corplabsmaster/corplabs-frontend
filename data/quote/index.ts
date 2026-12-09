import { QUOTE_COPY_V1, type QuoteCopy } from "./v1";

export type { QuoteCopy } from "./v1";

const COPY: Record<number, QuoteCopy> = { 1: QUOTE_COPY_V1 };

/** The copy that belongs to a rules version. A quote never renders any other. */
export function quoteCopyFor(rulesVersion: number): QuoteCopy {
  const copy = COPY[rulesVersion];
  if (!copy) throw new Error(`No quote copy for rules version ${rulesVersion}.`);
  return copy;
}
