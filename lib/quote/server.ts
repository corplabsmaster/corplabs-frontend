import "server-only";
import { headers } from "next/headers";
import { createAuth } from "./auth";
import { createDb } from "./db/client";
import { defaultMailer } from "./mail";
import type { QuoteDeps, RequestMeta } from "./service";
import { parseNotifyEmails } from "./lifecycle";
import { getStaff, parseStaffEmails } from "./staff";

/**
 * The live database, auth and mailer for the quote routes, created on first
 * use so the marketing site builds and runs without any of it configured.
 * Returns null until DATABASE_URL and BETTER_AUTH_SECRET are set; the quote
 * pages then show the sign-in screen and answer "not available".
 */
const globalForQuote = globalThis as unknown as { __quoteDeps?: QuoteDeps };

export function getQuoteDeps(): QuoteDeps | null {
  if (globalForQuote.__quoteDeps) return globalForQuote.__quoteDeps;
  const url = process.env.DATABASE_URL;
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!url || !secret) return null;
  // A short secret makes session cookies forgeable. Refuse it where it matters.
  if (secret.length < 32 && process.env.VERCEL_ENV === "production") {
    console.error("BETTER_AUTH_SECRET is shorter than 32 characters; the quote pages stay closed.");
    return null;
  }

  const baseURL =
    process.env.BETTER_AUTH_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
  const { db } = createDb(url);
  const auth = createAuth({
    db,
    secret,
    baseURL,
    secureCookies: baseURL.startsWith("https://"),
    next: true,
  });
  globalForQuote.__quoteDeps = { db, auth, sendMail: defaultMailer() };
  return globalForQuote.__quoteDeps;
}

/** Who is asking, for the log and the rate limits. */
export async function requestMeta(): Promise<RequestMeta & { headers: Headers }> {
  const h = await headers();
  return {
    headers: h,
    // On Vercel the first entry is the client; the platform overwrites the header.
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent"),
  };
}

/** The staff allowlist, read from STAFF_EMAILS on every call so a change needs no code. */
export function staffEmails(): Set<string> {
  return parseStaffEmails(process.env.STAFF_EMAILS);
}

/** Who is emailed when a viewer asks for more time or to start discovery. */
export function notifyEmails(): string[] {
  return parseNotifyEmails(process.env.QUOTE_NOTIFY_EMAILS, staffEmails());
}

/** Builds the address of a quote's staff page on the site the request came to. */
export function staffUrlFor(headers: Headers): (quoteId: string) => string {
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost:3000";
  const proto = headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return (quoteId) => `${proto}://${host}/staff/quotes/${quoteId}`;
}

/**
 * The signed-in staff member, or null. Every staff page and every staff
 * action starts here; nothing staff-only may run before it returns an email.
 */
export async function currentStaff(): Promise<{
  deps: QuoteDeps;
  email: string;
  meta: RequestMeta;
} | null> {
  const deps = getQuoteDeps();
  if (!deps) return null;
  const meta = await requestMeta();
  const email = await getStaff(deps, staffEmails(), meta.headers);
  return email ? { deps, email, meta } : null;
}
