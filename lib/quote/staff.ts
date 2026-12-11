import { and, count, desc, eq, isNull } from "drizzle-orm";
import { issueCode } from "./auth";
import type { QuoteDb } from "./db/client";
import {
  quote,
  quoteEvent,
  quoteViewer,
  type QuoteCopyOverrides,
  type QuotePreset,
  type TrainingRow,
} from "./db/schema";
import {
  DEFAULT_TIMELINE_TEMPLATE,
  TIMELINE_TEMPLATES,
  type TimelineTemplate,
} from "@/data/quote/packages";
import { capNoteFor, kindOfPick, timelineNoteFor, wholeAmount as whole, type Estimate } from "./notes";
import type { QuoteRules } from "./rules/types";
import {
  LIMITS,
  codeMail,
  findViewer,
  ipOverLimit,
  isCode,
  logEvent,
  normaliseEmail,
  overLimit,
  pretendSignIn,
  signInWithCode,
  verifyOverLimit,
  type NewQuote,
  type QuoteDeps,
  type QuoteRow,
  type RequestCodeResult,
  type RequestMeta,
} from "./service";

/**
 * The staff side: who may sign in, and what they can do to a quote. Like
 * service.ts this is free of Next.js; app/staff/actions.ts wraps it.
 */

/** A staff session is honoured for this long, whatever the cookie's own life. */
export const STAFF_SESSION_SECONDS = 12 * 60 * 60;

/** STAFF_EMAILS: comma- or space-separated. An empty list means nobody is staff. */
export function parseStaffEmails(raw: string | undefined): Set<string> {
  const emails = (raw ?? "").split(/[\s,;]+/).map((e) => normaliseEmail(e));
  return new Set(emails.filter((e): e is string => !!e));
}

/* ── Staff sign-in ────────────────────────────────────────────────────────── */

/** Same shape and same promise as requestCode(): the answer never says whether the email is staff. */
export async function requestStaffCode(
  deps: QuoteDeps,
  staff: Set<string>,
  input: { email: unknown },
  request: RequestMeta
): Promise<RequestCodeResult> {
  const email = normaliseEmail(input.email);
  if (!email) return { status: "invalid" };
  if (await ipOverLimit(deps.db, "req", request.ip, LIMITS.requestPerIp)) return { status: "limited" };

  return {
    status: "accepted",
    deliver: async () => {
      const listed = staff.has(email);
      // Silent, and counted for staff addresses only: see deliverCode().
      const limited = listed && (await overLimit(deps.db, `req:email:${email}`, LIMITS.requestPerEmail));
      const meta: Record<string, unknown> = { scope: "staff", listed };
      if (limited) meta.limited = true;
      await logEvent(deps.db, "code_requested", { email, meta }, request);
      if (!listed || limited) return;
      try {
        await deps.sendMail(codeMail(email, await issueCode(deps.auth, email)));
        await logEvent(deps.db, "code_sent", { email, meta: { scope: "staff" } }, request);
      } catch (error) {
        console.error("Staff code could not be sent:", error);
        await logEvent(
          deps.db,
          "code_send_failed",
          { email, meta: { scope: "staff", error: String(error).slice(0, 300) } },
          request
        );
      }
    },
  };
}

export async function verifyStaffCode(
  deps: QuoteDeps,
  staff: Set<string>,
  input: { email: unknown; code: unknown },
  request: RequestMeta
): Promise<{ status: "ok"; setCookie: string | null } | { status: "invalid" | "limited" }> {
  const email = normaliseEmail(input.email);
  const code = String(input.code ?? "").replace(/\s/g, "");
  if (!email || !isCode(code)) return { status: "invalid" };
  if (await ipOverLimit(deps.db, "verify", request.ip, LIMITS.verifyPerIp)) return { status: "limited" };

  const fail = async (reason: string) => {
    await logEvent(deps.db, "code_failed", { email, meta: { scope: "staff", reason } }, request);
    return { status: "invalid" as const };
  };
  if (!staff.has(email)) {
    await pretendSignIn(deps, code);
    return fail("unlisted");
  }
  if (await verifyOverLimit(deps.db, email)) return { status: "limited" };
  const signIn = await signInWithCode(deps, email, code);
  if (!signIn.ok) return fail(signIn.reason);
  await logEvent(deps.db, "signed_in", { email, meta: { scope: "staff" } }, request);
  return { status: "ok", setCookie: signIn.setCookie };
}

/**
 * THE staff gate. Every staff page and every staff action calls it, on every
 * request: the email must still be on the allowlist, and the session no more
 * than 12 hours old. Returns the staff member's email, or null.
 */
export async function getStaff(
  deps: QuoteDeps,
  staff: Set<string>,
  headers: Headers,
  now: Date = new Date()
): Promise<string | null> {
  const session = await deps.auth.api.getSession({ headers });
  const email = normaliseEmail(session?.user.email);
  if (!session || !email || !staff.has(email)) return null;
  const age = now.getTime() - new Date(session.session.createdAt).getTime();
  if (age > STAFF_SESSION_SECONDS * 1000) return null;
  return email;
}

/* ── Reading quotes ───────────────────────────────────────────────────────── */

export type QuoteStatus = "unopened" | "open" | "expired";

export function quoteStatus(row: Pick<QuoteRow, "accessStartedAt" | "expiresAt">, now = new Date()): QuoteStatus {
  if (!row.accessStartedAt || !row.expiresAt) return "unopened";
  return row.expiresAt > now ? "open" : "expired";
}

export async function listQuotes(db: QuoteDb) {
  const viewers = db
    .select({ quoteId: quoteViewer.quoteId, n: count().as("n") })
    .from(quoteViewer)
    .where(isNull(quoteViewer.removedAt))
    .groupBy(quoteViewer.quoteId)
    .as("viewers");
  return db
    .select({ quote, viewers: viewers.n })
    .from(quote)
    .leftJoin(viewers, eq(viewers.quoteId, quote.id))
    .orderBy(desc(quote.createdAt))
    .limit(500);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getQuoteDetail(db: QuoteDb, id: string) {
  if (!UUID.test(id)) return null;
  const [row] = await db.select().from(quote).where(eq(quote.id, id)).limit(1);
  if (!row) return null;
  const [viewers, events] = await Promise.all([
    db.select().from(quoteViewer).where(eq(quoteViewer.quoteId, id)).orderBy(quoteViewer.addedAt),
    db
      .select()
      .from(quoteEvent)
      .where(eq(quoteEvent.quoteId, id))
      .orderBy(desc(quoteEvent.createdAt))
      .limit(500),
  ]);
  return { quote: row, viewers, events };
}

/* ── Viewers ──────────────────────────────────────────────────────────────── */

export const MAX_VIEWERS = 20;

export type ViewerChange = "ok" | "invalid" | "exists" | "full" | "missing";

/**
 * Adds an email to a quote's list. An email that was removed earlier is put
 * back, but must accept the confidentiality statement again.
 */
export async function addViewer(
  db: QuoteDb,
  input: { quoteId: string; email: unknown; by: string },
  request: RequestMeta
): Promise<ViewerChange> {
  const email = normaliseEmail(input.email);
  if (!email) return "invalid";
  if (!UUID.test(input.quoteId)) return "missing";
  const all = await db.select().from(quoteViewer).where(eq(quoteViewer.quoteId, input.quoteId));
  const existing = all.find((v) => v.email === email);
  if (existing && !existing.removedAt) return "exists";
  if (all.filter((v) => !v.removedAt).length >= MAX_VIEWERS) return "full";

  if (existing) {
    await db
      .update(quoteViewer)
      .set({ removedAt: null, consentedAt: null, consentVersion: null, addedBy: input.by, addedAt: new Date() })
      .where(eq(quoteViewer.id, existing.id));
  } else {
    const [row] = await db.select({ id: quote.id }).from(quote).where(eq(quote.id, input.quoteId));
    if (!row) return "missing";
    await db.insert(quoteViewer).values({ quoteId: input.quoteId, email, addedBy: input.by });
  }
  await logEvent(db, "viewer_added", { quoteId: input.quoteId, email, meta: { by: input.by } }, request);
  return "ok";
}

/** Takes effect on the viewer's next request: getAccess() reads the list every time. */
export async function removeViewer(
  db: QuoteDb,
  input: { quoteId: string; email: unknown; by: string },
  request: RequestMeta
): Promise<ViewerChange> {
  const email = normaliseEmail(input.email);
  if (!email || !UUID.test(input.quoteId)) return "missing";
  const viewer = await findViewer(db, input.quoteId, email);
  if (!viewer) return "missing";
  await db
    .update(quoteViewer)
    .set({ removedAt: new Date() })
    .where(and(eq(quoteViewer.id, viewer.id), isNull(quoteViewer.removedAt)));
  await logEvent(db, "viewer_removed", { quoteId: input.quoteId, email, meta: { by: input.by } }, request);
  return "ok";
}

/* ── The create form ──────────────────────────────────────────────────────── */

export const FORM_PRESETS = 4;

export type QuoteFormField =
  | "clientName"
  | "project"
  | "viewerEmails"
  | "discoveryWeeks"
  | "presets"
  | "capNote"
  | "timelineNote"
  | "accessDays"
  | "trainingRows"
  | "monthlyIncludes"
  | "termsAllowances";

export type QuoteFormErrors = Partial<Record<QuoteFormField, string>>;

export type ParsedQuoteForm =
  | { ok: true; value: Omit<NewQuote, "createdBy"> }
  | { ok: false; errors: QuoteFormErrors };

/**
 * Training rows are typed one per line: `Title | Detail | Price`, where the
 * price is a number of hours (charged at the hourly rate), "included" or
 * "quoted". Returns null for a line that does not fit.
 */
export function parseTrainingRows(text: string): TrainingRow[] | null {
  const rows: TrainingRow[] = [];
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const parts = line.split("|").map((p) => p.trim());
    if (parts.length !== 3 || !parts[0] || !parts[1]) return null;
    const word = parts[2].toLowerCase();
    const hours = Number(word.replace(/\s*(hours?|h)$/, ""));
    if (word === "included" || word === "quoted") {
      rows.push({ title: parts[0], detail: parts[1], price: word });
    } else if (Number.isFinite(hours) && hours > 0 && hours <= 80) {
      rows.push({ title: parts[0], detail: parts[1], price: { hours } });
    } else {
      return null;
    }
  }
  return rows;
}

export function trainingRowsText(rows: TrainingRow[]): string {
  return rows
    .map((r) => `${r.title} | ${r.detail} | ${typeof r.price === "string" ? r.price : r.price.hours}`)
    .join("\n");
}

/**
 * Validates the staff form. `get` reads a field as text. Error values are
 * short codes; data/quote/staff.ts holds the sentences.
 *
 * The cap note and the timeline note are written here from the figures
 * (lib/quote/notes.ts), not taken from the browser, unless staff ticked
 * "edit manually" for that note. Either way the finished text is what the
 * quote stores.
 */
export function parseQuoteForm(get: (name: string) => string, rules: QuoteRules): ParsedQuoteForm {
  const errors: QuoteFormErrors = {};
  const text = (name: QuoteFormField, max: number, required = true) => {
    const value = get(name).trim();
    if (required && !value) errors[name] = "required";
    else if (value.length > max) errors[name] = "long";
    return value;
  };

  const clientName = text("clientName", 200);
  const project = text("project", 120);
  const capManual = get("capNoteManual") === "yes";
  const timelineManual = get("timelineNoteManual") === "yes";
  let capNote = capManual ? text("capNote", 2000) : "";
  let timelineNote = timelineManual ? text("timelineNote", 2000) : "";

  const rawEmails = get("viewerEmails").split(/[\s,;]+/).filter(Boolean);
  const emails = rawEmails.map((e) => normaliseEmail(e));
  const viewerEmails = [...new Set(emails.filter((e): e is string => !!e))];
  if (rawEmails.length === 0) errors.viewerEmails = "required";
  else if (emails.some((e) => !e)) errors.viewerEmails = "email";
  else if (viewerEmails.length > MAX_VIEWERS) errors.viewerEmails = "many";

  const discoveryWeeks = whole(get("discoveryWeeks"));
  if (!(discoveryWeeks >= 1 && discoveryWeeks <= rules.discovery.maxWeeks)) errors.discoveryWeeks = "range";

  const accessDays = whole(get("accessDays") || "3");
  if (!(accessDays >= 1 && accessDays <= 30)) errors.accessDays = "range";

  const presets: QuotePreset[] = [];
  const estimates: Estimate[] = [];
  for (let i = 0; i < FORM_PRESETS; i++) {
    const label = get(`presetLabel${i}`).trim();
    const amount = get(`presetBuild${i}`).trim();
    if (!label && !amount) continue;
    const build = whole(amount);
    if (!label || label.length > 40) errors.presets = "label";
    else if (!(build >= rules.minBuild && build <= rules.maxBuild)) errors.presets = "range";
    else {
      presets.push({ label, build });
      estimates.push({ build, kind: kindOfPick(get(`presetPick${i}`)) });
    }
  }
  if (presets.length === 0 && !errors.presets) errors.presets = "required";

  // Notes are generated only from figures that passed; their own errors are
  // enough when they did not.
  if (!errors.presets && !errors.discoveryWeeks) {
    if (!capManual) capNote = capNoteFor(rules, discoveryWeeks, estimates) ?? "";
    if (!timelineManual) {
      const picked = get("timelineTemplate") || DEFAULT_TIMELINE_TEMPLATE;
      const template = TIMELINE_TEMPLATES.find((t) => t === picked) as TimelineTemplate | undefined;
      const note = template ? timelineNoteFor(rules, discoveryWeeks, estimates, template) : null;
      if (note) timelineNote = note;
      else errors.timelineNote = "template";
    }
  }

  const copyOverrides: QuoteCopyOverrides = {};
  const monthlyIncludes = text("monthlyIncludes", 2000, false);
  const termsAllowances = text("termsAllowances", 1000, false);
  if (monthlyIncludes) copyOverrides.monthlyIncludes = monthlyIncludes;
  if (termsAllowances) copyOverrides.termsAllowances = termsAllowances;
  const trainingText = get("trainingRows").trim();
  if (trainingText) {
    const rows = parseTrainingRows(trainingText);
    if (!rows || rows.length > 12) errors.trainingRows = "format";
    else copyOverrides.trainingRows = rows;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      clientName,
      project,
      discoveryWeeks,
      presets,
      capNote,
      timelineNote,
      viewerEmails,
      accessDays,
      copyOverrides,
    },
  };
}
