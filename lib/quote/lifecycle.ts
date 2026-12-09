import { and, eq, gte, sql } from "drizzle-orm";
import { discoveryFor } from "./calc";
import type { QuoteDb } from "./db/client";
import { quote, quoteEvent } from "./db/schema";
import { lengthText, rm } from "./format";
import type { Mail } from "./mail";
import {
  findViewer,
  getAccess,
  logEvent,
  normaliseEmail,
  overLimit,
  type QuoteDeps,
  type QuoteRow,
  type RequestMeta,
} from "./service";

/**
 * What happens to a quote after it is opened: the two buttons a viewer can
 * press (more time, start discovery), the emails they send to staff, and the
 * staff controls over the access window. Free of Next.js, like service.ts.
 */

/** Button presses per viewer in 15 minutes, across both buttons. */
export const VIEWER_ACTION_LIMIT = 6;
export const MAX_ACCESS_DAYS = 30;

/**
 * Who is told when a viewer presses a button: QUOTE_NOTIFY_EMAILS, or every
 * staff address when that is not set.
 */
export function parseNotifyEmails(raw: string | undefined, staff: Set<string>): string[] {
  const listed = (raw ?? "")
    .split(/[\s,;]+/)
    .map((e) => normaliseEmail(e))
    .filter((e): e is string => !!e);
  return listed.length > 0 ? [...new Set(listed)] : [...staff];
}

export type ViewerRequestResult =
  /** Logged, and at least one staff address was emailed. */
  | "sent"
  /** This viewer has already asked; nothing new was sent. */
  | "already"
  | "limited"
  /** Logged, but no email went out. The viewer is told to write to us. */
  | "failed"
  /** Not signed in, not a viewer, or the quote is not in the state the button needs. */
  | "gate";

export interface ViewerRequestInput {
  token: string;
  headers: Headers;
  /** Staff addresses to email. */
  notify: string[];
  /** Address of this quote's staff page, for the email. */
  staffUrl: (quoteId: string) => string;
}

type RequestKind = "extension_requested" | "discovery_requested";

/** Earlier presses by this viewer that did reach staff. */
async function alreadyAsked(
  db: QuoteDb,
  kind: RequestKind,
  row: QuoteRow,
  email: string,
  since: Date | null
): Promise<boolean> {
  const rows = await db
    .select({ meta: quoteEvent.meta })
    .from(quoteEvent)
    .where(
      and(
        eq(quoteEvent.quoteId, row.id),
        eq(quoteEvent.type, kind),
        eq(quoteEvent.email, email),
        since ? gte(quoteEvent.createdAt, since) : undefined
      )
    );
  return rows.some((r) => r.meta?.notified !== false);
}

/** What the viewer's page should show for each button before it is pressed. */
export async function viewerRequests(
  db: QuoteDb,
  row: QuoteRow,
  email: string
): Promise<{ extension: boolean; discovery: boolean }> {
  const [extension, discovery] = await Promise.all([
    alreadyAsked(db, "extension_requested", row, email, row.expiresAt),
    alreadyAsked(db, "discovery_requested", row, email, null),
  ]);
  return { extension, discovery };
}

function staffMail(to: string, subject: string, lines: string[], row: QuoteRow, url: string): Mail {
  return {
    to,
    subject,
    text: [...lines, "", `Quote: ${row.publicId} · ${row.clientName} · ${row.project}`, url, "", "Corplabs quotes"].join(
      "\n"
    ),
  };
}

async function handleRequest(
  deps: QuoteDeps,
  kind: RequestKind,
  input: ViewerRequestInput,
  request: RequestMeta,
  now: Date
): Promise<ViewerRequestResult> {
  const access = await getAccess(deps, { token: input.token, headers: input.headers }, now);
  // More time is for an expired quote; starting discovery is for an open one.
  const needed = kind === "extension_requested" ? "expired" : "open";
  if (access.state !== needed) return "gate";
  const { quote: row, viewerEmail: email } = access;

  if (await overLimit(deps.db, `act:email:${email}`, VIEWER_ACTION_LIMIT)) return "limited";
  const since = kind === "extension_requested" ? row.expiresAt : null;
  if (await alreadyAsked(deps.db, kind, row, email, since)) return "already";

  const url = input.staffUrl(row.id);
  const [subject, lines] =
    kind === "extension_requested"
      ? [
          `${row.clientName}: ${email} asked for more time`,
          [
            `${email} opened the estimate after its access window closed and asked for more time.`,
            "To let them back in, open the quote and press Reopen.",
          ],
        ]
      : [
          `${row.clientName}: ${email} wants to start discovery`,
          [
            `${email} pressed "Start discovery" on the estimate.`,
            `Discovery quoted: ${lengthText(row.discoveryWeeks)}, ${rm(discoveryFor(row.rulesSnapshot, row.discoveryWeeks).fee)}.`,
          ],
        ];

  let notified = 0;
  let lastError = "";
  for (const to of input.notify) {
    try {
      await deps.sendMail(staffMail(to, subject, lines, row, url));
      notified++;
    } catch (error) {
      console.error("Quote notification could not be sent:", error);
      lastError = String(error).slice(0, 300);
    }
  }
  const meta: Record<string, unknown> = { notified: notified > 0 };
  if (notified === 0) meta.error = lastError || "no staff address to notify";
  await logEvent(deps.db, kind, { quoteId: row.id, email, meta }, request);
  return notified > 0 ? "sent" : "failed";
}

export function requestMoreTime(
  deps: QuoteDeps,
  input: ViewerRequestInput,
  request: RequestMeta,
  now: Date = new Date()
): Promise<ViewerRequestResult> {
  return handleRequest(deps, "extension_requested", input, request, now);
}

export function requestDiscovery(
  deps: QuoteDeps,
  input: ViewerRequestInput,
  request: RequestMeta,
  now: Date = new Date()
): Promise<ViewerRequestResult> {
  return handleRequest(deps, "discovery_requested", input, request, now);
}

export function reopenedMail(to: string, until: Date): Mail {
  const date = new Intl.DateTimeFormat("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(until);
  return {
    to,
    subject: "Your Corplabs estimate is open again",
    text: [
      "You asked for more time with your estimate. It is open again.",
      "",
      `Access ends on ${date} (Malaysia time).`,
      "Use the link you were sent before and sign in with this email address.",
      "",
      "Corplabs",
    ].join("\n"),
  };
}

/* ── Staff controls over the access window ────────────────────────────────── */

export type WindowChange = "ok" | "missing" | "range" | "unopened";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Opens the quote for `days` from now, whether it has expired or is still
 * open. A quote nobody has signed in to has no window yet, so there is nothing
 * to reopen. Viewers who asked for more time since it closed are emailed; the
 * email names no client and carries no link.
 */
export async function reopenQuote(
  deps: Pick<QuoteDeps, "db" | "sendMail">,
  input: { quoteId: string; days: number; by: string },
  request: RequestMeta,
  now: Date = new Date()
): Promise<WindowChange> {
  const { db } = deps;
  if (!UUID.test(input.quoteId)) return "missing";
  const { days } = input;
  if (!Number.isInteger(days) || days < 1 || days > MAX_ACCESS_DAYS) return "range";
  const [row] = await db.select().from(quote).where(eq(quote.id, input.quoteId)).limit(1);
  if (!row) return "missing";
  if (!row.accessStartedAt) return "unopened";
  const [updated] = await db
    .update(quote)
    .set({ expiresAt: sql`now() + make_interval(days => ${days})` })
    .where(eq(quote.id, row.id))
    .returning({ expiresAt: quote.expiresAt });

  // Tell the viewers who asked, if they are still on the list.
  const told: string[] = [];
  if (row.expiresAt && row.expiresAt <= now) {
    const asked = await db
      .selectDistinct({ email: quoteEvent.email })
      .from(quoteEvent)
      .where(
        and(
          eq(quoteEvent.quoteId, row.id),
          eq(quoteEvent.type, "extension_requested"),
          gte(quoteEvent.createdAt, row.expiresAt)
        )
      );
    for (const { email } of asked) {
      if (!email || !(await findViewer(db, row.id, email))) continue;
      try {
        await deps.sendMail(reopenedMail(email, updated.expiresAt!));
        told.push(email);
      } catch (error) {
        console.error("Reopen notice could not be sent:", error);
      }
    }
  }
  await logEvent(db, "reopened", { quoteId: row.id, email: input.by, meta: { days, told } }, request);
  return "ok";
}

/** Ends access now. Viewers see the expired screen on their next request. */
export async function closeQuote(
  db: QuoteDb,
  input: { quoteId: string; by: string },
  request: RequestMeta
): Promise<WindowChange> {
  if (!UUID.test(input.quoteId)) return "missing";
  const [row] = await db.select().from(quote).where(eq(quote.id, input.quoteId)).limit(1);
  if (!row) return "missing";
  if (!row.accessStartedAt) return "unopened";
  await db.update(quote).set({ expiresAt: sql`now()` }).where(eq(quote.id, row.id));
  await logEvent(db, "closed", { quoteId: row.id, email: input.by }, request);
  return "ok";
}
