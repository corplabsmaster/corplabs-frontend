import type { QuoteCopy } from "@/data/quote";
import { buildWeeksFor, discoveryFor, roundRM } from "./calc";
import type { QuotePreset } from "./db/schema";
import { fill, listText, percent, rm, weeksText } from "./format";
import type { QuoteRules } from "./rules/types";

export type CopyContext = Record<string, string | number>;

export interface QuoteForCopy {
  clientName: string;
  project: string;
  publicId: string;
  discoveryWeeks: number;
  presets: QuotePreset[];
  capNote: string;
  timelineNote: string;
  createdAt: Date;
  rulesSnapshot: QuoteRules;
}

/** "December 2026", by the calendar in Kuala Lumpur. */
export function quoteDate(date: Date): string {
  return new Intl.DateTimeFormat("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    month: "long",
    year: "numeric",
  }).format(date);
}

/** The sentence under the build presets, worked out from the presets themselves. */
export function presetNote(rules: QuoteRules, weeks: number, presets: QuotePreset[], copy: QuoteCopy) {
  const fee = discoveryFor(rules, weeks).fee;
  const template = presets.length === 1 ? copy.presetNote.one : copy.presetNote.many;
  return fill(template, {
    discFee: rm(fee),
    totals: listText(presets.map((p) => rm(fee + p.build))),
  });
}

/**
 * Every value the copy's `{placeholders}` can name that does not move with
 * the sliders. Money is already formatted. Built on the server, after the
 * gate, from the quote's own snapshot.
 */
export function buildCopyContext(q: QuoteForCopy, viewerEmail: string, copy: QuoteCopy): CopyContext {
  const r = q.rulesSnapshot;
  const T = r.termMonths;
  const ex = r.example;
  const light = discoveryFor(r, 1);
  const quoted = discoveryFor(r, q.discoveryWeeks);
  const longer = discoveryFor(r, q.discoveryWeeks * 2);
  const exFirst = discoveryFor(r, ex.discoveryWeeks).fee + ex.build;
  return {
    client: q.clientName,
    project: q.project,
    date: quoteDate(q.createdAt),
    docId: q.publicId,
    viewer: viewerEmail,
    capNote: q.capNote,
    timelineNote: q.timelineNote,
    presetNote: presetNote(r, q.discoveryWeeks, q.presets, copy),

    term: T,
    termNext: T + 1,
    depositMonths: r.depositMonths,
    depositNext: r.depositMonths + 1,
    ownPct: percent(r.ownership),
    supportPct: percent(r.supportRate),
    supportHours: r.supportHours,
    lightWeeks: weeksText(light.weeks),
    defaultWeeks: weeksText(quoted.weeks),
    longWeeks: weeksText(longer.weeks),
    minWeeks: light.weeks + buildWeeksFor(r, r.minBuild),
    exMonth: ex.month,
    exBefore: ex.month - 1,
    exFirstEnd: ex.month + T - 1,
    exBothOff: ex.month + T,

    weeklyRate: rm(r.discovery.weeklyRate),
    discLight: rm(light.fee),
    discDefault: rm(quoted.fee),
    discLong: rm(longer.fee),
    minBuild: rm(r.minBuild),
    maxBuild: rm(r.maxBuild),
    minTotal: rm(light.fee + r.minBuild),
    hourly: rm(r.hourly),
    supportHoursCost: rm(r.supportHours * r.hourly),
    supportMin: rm(r.running),
    supportEdge: rm((r.running * 12) / r.supportRate),
    round: rm(r.round),
    exFirst: rm(exFirst),
    exExtra: rm(ex.extra),
    exExtraOwn: rm(roundRM(r, ex.extra * (1 + r.ownership))),
  };
}
