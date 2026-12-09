import { randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { CODE_LENGTH, CODE_TTL_SECONDS, issueCode, type QuoteAuth } from "./auth";
import type { QuoteDb } from "./db/client";
import {
  quote,
  quoteEvent,
  quoteRateLimit,
  quoteViewer,
  type QuoteCopyOverrides,
  type QuoteEventType,
  type QuotePreset,
} from "./db/schema";
import type { Mail, SendMail } from "./mail";
import { CURRENT_RULES, snapshotRules, type QuoteRules } from "./rules";

/**
 * Everything the quote pages do, free of Next.js so it can be tested against a
 * real database. The server actions and the page are thin wrappers over this.
 */

export interface QuoteDeps {
  db: QuoteDb;
  auth: QuoteAuth;
  sendMail: SendMail;
}

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export type QuoteRow = typeof quote.$inferSelect;

/** Bump when the wording in data/quote/gate.ts changes; it is logged with each acceptance. */
export const CONSENT_VERSION = "2026-12";

const WINDOW_SECONDS = 15 * 60;
export const LIMITS = {
  requestPerEmail: 3,
  requestPerIp: 10,
  verifyPerEmail: 10,
  verifyPerIp: 20,
  /** Attempts per email in 24 hours, so guessing cannot simply wait out each window. */
  verifyPerEmailDaily: 30,
} as const;
const DAY_SECONDS = 24 * 60 * 60;

/** A stand-in address: it never has a code, so a sign-in with it always fails. */
const NOBODY = "nobody@quotes.invalid";

/* ── Small helpers ────────────────────────────────────────────────────────── */

export function normaliseEmail(input: unknown): string | null {
  const email = String(input ?? "").trim().toLowerCase();
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

/** 32 random bytes, base64url. Checked before any database work. */
export function isQuoteToken(input: unknown): input is string {
  return typeof input === "string" && /^[A-Za-z0-9_-]{43}$/.test(input);
}

export function newQuoteToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Counts one hit against a key and reports whether it is over the limit.
 * A fixed window in Postgres: correct across serverless instances, which the
 * in-memory map in /api/contact is not.
 */
export async function overLimit(
  db: QuoteDb,
  key: string,
  max: number,
  windowSeconds: number = WINDOW_SECONDS
): Promise<boolean> {
  const stale = sql`${quoteRateLimit.windowStart} < now() - make_interval(secs => ${windowSeconds})`;
  const [row] = await db
    .insert(quoteRateLimit)
    .values({ key, count: 1 })
    .onConflictDoUpdate({
      target: quoteRateLimit.key,
      set: {
        count: sql`case when ${stale} then 1 else ${quoteRateLimit.count} + 1 end`,
        windowStart: sql`case when ${stale} then now() else ${quoteRateLimit.windowStart} end`,
      },
    })
    .returning({ count: quoteRateLimit.count });
  return row.count > max;
}

/**
 * The per-address limit. It is checked before anything keyed on an email, so
 * one address cannot spend other people's budgets. Where the platform gives
 * no client address there is nothing to key on, and the email limits stand alone.
 */
export async function ipOverLimit(db: QuoteDb, scope: string, ip: string | null, max: number): Promise<boolean> {
  return ip ? overLimit(db, `${scope}:ip:${ip}`, max) : false;
}

/** Both limits on checking codes for one email: per window, and per day. */
export async function verifyOverLimit(db: QuoteDb, email: string): Promise<boolean> {
  const window = await overLimit(db, `verify:email:${email}`, LIMITS.verifyPerEmail);
  const day = await overLimit(db, `verify-day:email:${email}`, LIMITS.verifyPerEmailDaily, DAY_SECONDS);
  return window || day;
}

/** Spends about as long as a real check, so a refusal does not show the email was unlisted. */
export async function pretendSignIn(deps: QuoteDeps, code: string): Promise<void> {
  await signInWithCode(deps, NOBODY, code);
}

export async function logEvent(
  db: QuoteDb,
  type: QuoteEventType,
  fields: { quoteId?: string | null; email?: string | null; meta?: Record<string, unknown> },
  request: RequestMeta
): Promise<void> {
  await db.insert(quoteEvent).values({
    type,
    quoteId: fields.quoteId ?? null,
    email: fields.email ?? null,
    meta: fields.meta,
    ip: request.ip,
    userAgent: request.userAgent?.slice(0, 400) ?? null,
  });
}

async function findQuote(db: QuoteDb, token: string): Promise<QuoteRow | undefined> {
  if (!isQuoteToken(token)) return undefined;
  const [row] = await db.select().from(quote).where(eq(quote.token, token)).limit(1);
  return row;
}

export async function findViewer(db: QuoteDb, quoteId: string, email: string) {
  const [row] = await db
    .select()
    .from(quoteViewer)
    .where(
      and(eq(quoteViewer.quoteId, quoteId), eq(quoteViewer.email, email), isNull(quoteViewer.removedAt))
    )
    .limit(1);
  return row;
}

/* ── Requesting a code ────────────────────────────────────────────────────── */

export type RequestCodeResult =
  | { status: "invalid" }
  | { status: "limited" }
  /** `deliver` does the quote lookup and the sending; run it after responding. */
  | { status: "accepted"; deliver: () => Promise<void> };

/**
 * First half of a code request. Nothing here depends on whether the email is
 * on the quote's list, so the response — and how long it takes — is the same
 * for a listed and an unlisted address. The caller runs `deliver` afterwards.
 */
export async function requestCode(
  deps: QuoteDeps,
  input: { token: string; email: unknown },
  request: RequestMeta
): Promise<RequestCodeResult> {
  const email = normaliseEmail(input.email);
  if (!email) return { status: "invalid" };

  if (await ipOverLimit(deps.db, "req", request.ip, LIMITS.requestPerIp)) return { status: "limited" };

  return {
    status: "accepted",
    deliver: () => deliverCode(deps, { token: input.token, email }, request),
  };
}

export function codeMail(email: string, code: string): Mail {
  return {
    to: email,
    subject: `${code} is your Corplabs sign-in code`,
    text: [
      `Your sign-in code is ${code}`,
      "",
      `It works once and expires in ${CODE_TTL_SECONDS / 60} minutes.`,
      "If you did not ask for this code, you can ignore this email.",
      "",
      "Corplabs",
    ].join("\n"),
  };
}

async function deliverCode(
  deps: QuoteDeps,
  input: { token: string; email: string },
  request: RequestMeta
): Promise<void> {
  const { db } = deps;
  const { email } = input;
  const row = await findQuote(db, input.token);
  const viewer = row ? await findViewer(db, row.id, email) : undefined;
  // The per-email limit counts only listed addresses and is silent: the
  // caller was already told "accepted", like everyone else. So a stranger can
  // neither learn who is listed nor fill the table with made-up addresses.
  const limited = !!viewer && (await overLimit(db, `req:email:${email}`, LIMITS.requestPerEmail));
  const meta: Record<string, unknown> = { listed: !!viewer };
  if (limited) meta.limited = true;
  await logEvent(db, "code_requested", { quoteId: row?.id, email, meta }, request);
  if (!row || !viewer || limited) return;

  try {
    const code = await issueCode(deps.auth, email);
    await deps.sendMail(codeMail(email, code));
    await logEvent(db, "code_sent", { quoteId: row.id, email }, request);
  } catch (error) {
    console.error("Quote code could not be sent:", error);
    await logEvent(
      db,
      "code_send_failed",
      { quoteId: row.id, email, meta: { error: String(error).slice(0, 300) } },
      request
    );
  }
}

/* ── Verifying a code ─────────────────────────────────────────────────────── */

/** Spends the code and opens a session. `reason` is Better Auth's error code. */
export async function signInWithCode(
  deps: QuoteDeps,
  email: string,
  code: string
): Promise<{ ok: true; setCookie: string | null } | { ok: false; reason: string }> {
  try {
    const { headers } = await deps.auth.api.signInEmailOTP({
      body: { email, otp: code },
      returnHeaders: true,
    });
    return { ok: true, setCookie: headers.get("set-cookie") };
  } catch (error) {
    const reason = (error as { body?: { code?: string } })?.body?.code ?? "error";
    if (reason === "error") console.error("Quote sign-in failed unexpectedly:", error);
    return { ok: false, reason };
  }
}

export function isCode(input: string): boolean {
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(input);
}

export type VerifyCodeResult =
  | { status: "consent" }
  | { status: "invalid" }
  | { status: "limited" }
  /** `setCookie` carries the session cookie where next/headers is not in play. */
  | { status: "ok"; setCookie: string | null };

export async function verifyCode(
  deps: QuoteDeps,
  input: { token: string; email: unknown; code: unknown; consent: boolean },
  request: RequestMeta
): Promise<VerifyCodeResult> {
  const { db } = deps;
  // The tick comes first: without it the code is not even looked at.
  if (!input.consent) return { status: "consent" };

  const email = normaliseEmail(input.email);
  const code = String(input.code ?? "").replace(/\s/g, "");
  if (!email || !isCode(code)) return { status: "invalid" };

  if (await ipOverLimit(db, "verify", request.ip, LIMITS.verifyPerIp)) return { status: "limited" };

  const row = await findQuote(db, input.token);
  const viewer = row ? await findViewer(db, row.id, email) : undefined;
  if (!row || !viewer) {
    await pretendSignIn(deps, code);
    await logEvent(db, "code_failed", { quoteId: row?.id, email, meta: { reason: "unlisted" } }, request);
    return { status: "invalid" };
  }
  // Counted only for a listed email on a real quote, so locking a viewer out
  // takes the quote's address as well as theirs.
  if (await verifyOverLimit(db, email)) return { status: "limited" };

  const signIn = await signInWithCode(deps, email, code);
  if (!signIn.ok) {
    await logEvent(db, "code_failed", { quoteId: row.id, email, meta: { reason: signIn.reason } }, request);
    return { status: "invalid" };
  }
  const setCookie = signIn.setCookie;

  const now = new Date();
  await db
    .update(quoteViewer)
    .set({ consentedAt: now, consentVersion: CONSENT_VERSION })
    .where(eq(quoteViewer.id, viewer.id));
  // The access window opens at the first sign-in by any viewer.
  await db
    .update(quote)
    .set({
      accessStartedAt: now,
      expiresAt: sql`now() + make_interval(days => ${quote.accessDays})`,
    })
    .where(and(eq(quote.id, row.id), isNull(quote.accessStartedAt)));
  await logEvent(
    db,
    "consent_accepted",
    { quoteId: row.id, email, meta: { version: CONSENT_VERSION } },
    request
  );
  await logEvent(db, "signed_in", { quoteId: row.id, email }, request);
  return { status: "ok", setCookie };
}

/* ── The gate ─────────────────────────────────────────────────────────────── */

export type QuoteAccess =
  /** Not signed in, not on this quote's list, or no such quote: all look alike. */
  | { state: "gate" }
  | { state: "expired"; quote: QuoteRow; viewerEmail: string }
  | { state: "open"; quote: QuoteRow; viewerEmail: string };

/**
 * THE gate. The page and every viewer action call this on every request, so
 * removing a viewer or passing the expiry takes effect at once, whatever the
 * session cookie says.
 */
export async function getAccess(
  deps: QuoteDeps,
  input: { token: string; headers: Headers },
  now: Date = new Date()
): Promise<QuoteAccess> {
  if (!isQuoteToken(input.token)) return { state: "gate" };
  const session = await deps.auth.api.getSession({ headers: input.headers });
  const email = normaliseEmail(session?.user.email);
  if (!email) return { state: "gate" };

  const row = await findQuote(deps.db, input.token);
  if (!row) return { state: "gate" };
  const viewer = await findViewer(deps.db, row.id, email);
  if (!viewer || !viewer.consentedAt) return { state: "gate" };

  if (row.expiresAt && row.expiresAt <= now) {
    return { state: "expired", quote: row, viewerEmail: email };
  }
  return { state: "open", quote: row, viewerEmail: email };
}

/* ── Creating a quote ─────────────────────────────────────────────────────── */

export interface NewQuote {
  clientName: string;
  project: string;
  discoveryWeeks: number;
  presets: QuotePreset[];
  capNote: string;
  timelineNote: string;
  viewerEmails: string[];
  accessDays?: number;
  copyOverrides?: QuoteCopyOverrides;
  createdBy: string;
  /** Tests and seeding only; otherwise generated. */
  token?: string;
  rules?: QuoteRules;
}

export async function createQuote(db: QuoteDb, input: NewQuote): Promise<QuoteRow> {
  const rules = snapshotRules(input.rules ?? CURRENT_RULES);
  const weeks = input.discoveryWeeks;
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > rules.discovery.maxWeeks) {
    throw new Error(`Discovery must be 1 to ${rules.discovery.maxWeeks} whole weeks.`);
  }
  if (input.presets.length === 0) throw new Error("A quote needs at least one build preset.");
  for (const p of input.presets) {
    if (!(p.build >= rules.minBuild && p.build <= rules.maxBuild)) {
      throw new Error(`Preset "${p.label}" is outside the build range.`);
    }
  }
  const emails = [...new Set(input.viewerEmails.map((e) => normaliseEmail(e)))];
  if (emails.length === 0 || emails.some((e) => !e)) throw new Error("Viewer emails are not valid.");
  const token = input.token ?? newQuoteToken();
  if (!isQuoteToken(token)) throw new Error("Quote token must be 32 random bytes, base64url.");

  return db.transaction(async (tx) => {
    const seq = await tx.execute<{ n: string }>(sql`select nextval('quote_public_seq') as n`);
    const kl = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kuala_Lumpur",
      year: "2-digit",
      month: "2-digit",
    }).formatToParts(new Date());
    const part = (type: string) => kl.find((p) => p.type === type)!.value;
    const publicId = `CPL-${part("year")}${part("month")}-${String(seq.rows[0].n).padStart(4, "0")}`;

    const [row] = await tx
      .insert(quote)
      .values({
        publicId,
        token,
        clientName: input.clientName.trim(),
        project: input.project.trim(),
        discoveryWeeks: weeks,
        presets: input.presets,
        capNote: input.capNote.trim(),
        timelineNote: input.timelineNote.trim(),
        copyOverrides: input.copyOverrides ?? {},
        rulesVersion: rules.version,
        rulesSnapshot: rules,
        accessDays: input.accessDays ?? 3,
        createdBy: input.createdBy,
      })
      .returning();
    await tx.insert(quoteViewer).values(
      emails.map((email) => ({ quoteId: row.id, email: email!, addedBy: input.createdBy }))
    );
    await tx.insert(quoteEvent).values({
      type: "created",
      quoteId: row.id,
      email: input.createdBy,
      meta: { viewers: emails },
    });
    return row;
  });
}
