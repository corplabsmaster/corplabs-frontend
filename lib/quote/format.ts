/** Wording helpers shared by the server-rendered copy and the calculator. */

const fmt = new Intl.NumberFormat("en-MY", { maximumFractionDigits: 0 });

export function num(n: number): string {
  return fmt.format(n);
}

export function rm(n: number): string {
  return `RM ${fmt.format(n)}`;
}

export function weeksText(n: number): string {
  return `${n} ${n === 1 ? "week" : "weeks"}`;
}

export function monthsText(weeks: number): string {
  const m = Math.round(weeks / 4.345);
  return `${m} ${m === 1 ? "month" : "months"}`;
}

export function lengthText(weeks: number): string {
  return weeksText(weeks) + (weeks >= 4 ? ` (about ${monthsText(weeks)})` : "");
}

export function readyText(weeks: number): string {
  return weeks < 12 ? `About ${weeksText(weeks)}` : `About ${monthsText(weeks)}`;
}

export function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

/** "a", "a and b", "a, b and c". */
export function listText(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * Fills `{name}` placeholders from a flat context. An unknown name throws, so
 * a typo in the copy fails a test instead of reaching a client.
 */
export function fill(template: string, ctx: Record<string, string | number>): string {
  return template.replace(/\{([\w.]+)\}/g, (_, key: string) => {
    if (!(key in ctx)) throw new Error(`Quote copy: unknown placeholder {${key}}`);
    return String(ctx[key]);
  });
}
