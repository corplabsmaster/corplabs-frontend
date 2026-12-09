import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAuth } from "@/lib/quote/auth";
import { createDb, type QuoteDb } from "@/lib/quote/db/client";
import { quote, quoteEvent, quoteViewer, verification } from "@/lib/quote/db/schema";
import {
  VIEWER_ACTION_LIMIT,
  closeQuote,
  parseNotifyEmails,
  reopenQuote,
  requestDiscovery,
  requestMoreTime,
  viewerRequests,
} from "@/lib/quote/lifecycle";
import type { Mail } from "@/lib/quote/mail";
import {
  CONSENT_VERSION,
  LIMITS,
  createQuote,
  getAccess,
  newQuoteToken,
  requestCode,
  verifyCode,
  type QuoteDeps,
  type QuoteRow,
  type RequestMeta,
} from "@/lib/quote/service";
import {
  STAFF_SESSION_SECONDS,
  addViewer,
  getQuoteDetail,
  getStaff,
  listQuotes,
  parseStaffEmails,
  removeViewer,
  requestStaffCode,
  verifyStaffCode,
} from "@/lib/quote/staff";

/**
 * Runs against a real Postgres, because the behaviour under test (single-use
 * codes, attempt counting, expiry) lives in Better Auth and the database.
 * Set QUOTE_TEST_DATABASE_URL to a THROWAWAY database: its public schema is
 * dropped. Without it the suite is skipped.
 */
const url = process.env.QUOTE_TEST_DATABASE_URL;

describe.skipIf(!url)("quote service", () => {
  let db: QuoteDb;
  let close: () => Promise<void>;
  let deps: QuoteDeps;
  let outbox: Mail[];
  let a: QuoteRow;
  let b: QuoteRow;
  let ipCounter = 0;
  /** A fresh address per call, so the per-IP limit never interferes. */
  const from = (): RequestMeta => ({ ip: `10.0.0.${++ipCounter}`, userAgent: "vitest" });

  const sample = (emails: string[]) => ({
    clientName: "Sample Client Sdn Bhd",
    project: "Sample Project",
    discoveryWeeks: 3,
    presets: [{ label: "Pilot", build: 38000 }],
    capNote: "Cap note.",
    timelineNote: "Timeline note.",
    viewerEmails: emails,
    createdBy: "test",
  });

  /** Requests a code and returns the one that was emailed, if any. */
  async function codeFor(row: QuoteRow | { token: string }, email: string): Promise<string | null> {
    const before = outbox.length;
    const result = await requestCode(deps, { token: row.token, email }, from());
    expect(result.status).toBe("accepted");
    if (result.status === "accepted") await result.deliver();
    const mail = outbox[before];
    return mail ? /(\d{6})/.exec(mail.subject)![1] : null;
  }

  async function signIn(row: QuoteRow, email: string): Promise<Headers> {
    const code = await codeFor(row, email);
    const result = await verifyCode(deps, { token: row.token, email, code, consent: true }, from());
    expect(result.status).toBe("ok");
    const cookie = result.status === "ok" ? result.setCookie! : "";
    return new Headers({ cookie: cookie.split(";")[0] });
  }

  const events = async (quoteId: string, type: string) =>
    (await db.select().from(quoteEvent).where(eq(quoteEvent.quoteId, quoteId))).filter(
      (e) => e.type === type
    );

  beforeAll(async () => {
    const created = createDb(url!);
    db = created.db;
    close = () => created.pool.end();
    await db.execute(sql`drop schema if exists public cascade`);
    await db.execute(sql`drop schema if exists drizzle cascade`);
    await db.execute(sql`create schema public`);
    await migrate(db, { migrationsFolder: path.resolve(__dirname, "../../../drizzle") });
    outbox = [];
    deps = {
      db,
      auth: createAuth({
        db,
        secret: "test-secret-test-secret-test-secret",
        baseURL: "http://localhost:3000",
        secureCookies: false,
        next: false,
      }),
      sendMail: async (mail) => void outbox.push(mail),
    };
  });

  afterAll(async () => {
    await close?.();
  });

  beforeEach(async () => {
    await db.execute(
      sql`truncate quote, quote_event, quote_rate_limit, auth_user, auth_verification cascade`
    );
    outbox.length = 0;
    a = await createQuote(db, sample(["ana@client.test", "Ben@Client.test"]));
    b = await createQuote(db, sample(["cy@other.test"]));
  });

  it("creates a quote with an ID, a token and a rules snapshot", () => {
    expect(a.publicId).toMatch(/^CPL-\d{4}-\d{4}$/);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.token).not.toBe(b.token);
    expect(a.rulesSnapshot.termMonths).toBe(36);
    expect(a.accessStartedAt).toBeNull();
  });

  it("sends a code to a listed email and none to an unlisted one, with the same result", async () => {
    expect(await codeFor(a, "ana@client.test")).toMatch(/^\d{6}$/);
    expect(await codeFor(a, "stranger@else.test")).toBeNull();
    // Listed on another quote is still unlisted here.
    expect(await codeFor(a, "cy@other.test")).toBeNull();
    // An unknown token behaves like an unlisted email.
    expect(await codeFor({ token: newQuoteToken() }, "ana@client.test")).toBeNull();
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe("ana@client.test");

    const requested = await events(a.id, "code_requested");
    expect(requested.map((e) => (e.meta as { listed: boolean }).listed).sort()).toEqual([
      false,
      false,
      true,
    ]);
    expect(await events(a.id, "code_sent")).toHaveLength(1);
  });

  it("signs a viewer in, opens the quote and logs it", async () => {
    const headers = await signIn(a, "BEN@client.test ");
    const access = await getAccess(deps, { token: a.token, headers });
    expect(access.state).toBe("open");
    expect(access.state === "open" && access.viewerEmail).toBe("ben@client.test");
    expect(await events(a.id, "signed_in")).toHaveLength(1);
    const [consent] = await events(a.id, "consent_accepted");
    expect(consent.email).toBe("ben@client.test");
    expect(consent.meta).toEqual({ version: CONSENT_VERSION });
    expect(consent.ip).toMatch(/^10\.0\.0\./);
  });

  it("shows the gate without a session", async () => {
    const access = await getAccess(deps, { token: a.token, headers: new Headers() });
    expect(access).toEqual({ state: "gate" });
  });

  it("rejects a code without the consent tick, and accepts nothing as consent", async () => {
    const code = await codeFor(a, "ana@client.test");
    const email = "ana@client.test";
    const refused = await verifyCode(deps, { token: a.token, email, code, consent: false }, from());
    expect(refused.status).toBe("consent");
    expect(await events(a.id, "consent_accepted")).toHaveLength(0);
    // The code was not spent by the refused attempt.
    const ok = await verifyCode(deps, { token: a.token, email, code, consent: true }, from());
    expect(ok.status).toBe("ok");
  });

  it("a code works once", async () => {
    const email = "ana@client.test";
    const code = await codeFor(a, email);
    const input = { token: a.token, email, code, consent: true };
    expect((await verifyCode(deps, input, from())).status).toBe("ok");
    expect((await verifyCode(deps, input, from())).status).toBe("invalid");
  });

  it("an expired code fails", async () => {
    const email = "ana@client.test";
    const code = await codeFor(a, email);
    await db.update(verification).set({ expiresAt: new Date(Date.now() - 60_000) });
    const result = await verifyCode(deps, { token: a.token, email, code, consent: true }, from());
    expect(result.status).toBe("invalid");
    const [failed] = await events(a.id, "code_failed");
    expect((failed.meta as { reason: string }).reason).toBe("OTP_EXPIRED");
  });

  it("a code locks after five wrong attempts", async () => {
    const email = "ana@client.test";
    const code = (await codeFor(a, email))!;
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      const r = await verifyCode(deps, { token: a.token, email, code: wrong, consent: true }, from());
      expect(r.status).toBe("invalid");
    }
    const right = await verifyCode(deps, { token: a.token, email, code, consent: true }, from());
    expect(right.status).toBe("invalid");
    expect(await events(a.id, "signed_in")).toHaveLength(0);
  });

  it("a code for one quote does not verify an unlisted email on another", async () => {
    const code = await codeFor(b, "cy@other.test");
    const result = await verifyCode(
      deps,
      { token: a.token, email: "cy@other.test", code, consent: true },
      from()
    );
    expect(result.status).toBe("invalid");
  });

  it("a viewer of one quote cannot open another", async () => {
    const headers = await signIn(a, "ana@client.test");
    expect((await getAccess(deps, { token: b.token, headers })).state).toBe("gate");
    expect((await getAccess(deps, { token: newQuoteToken(), headers })).state).toBe("gate");
    expect((await getAccess(deps, { token: "short", headers })).state).toBe("gate");
  });

  it("a removed viewer loses access on the next request", async () => {
    const headers = await signIn(a, "ana@client.test");
    await db
      .update(quoteViewer)
      .set({ removedAt: new Date() })
      .where(eq(quoteViewer.email, "ana@client.test"));
    expect((await getAccess(deps, { token: a.token, headers })).state).toBe("gate");
    expect(await codeFor(a, "ana@client.test")).toBeNull();
  });

  it("the access window opens at the first sign-in and then expires", async () => {
    const headers = await signIn(a, "ana@client.test");
    const [row] = await db.select().from(quote).where(eq(quote.id, a.id));
    expect(row.accessStartedAt).not.toBeNull();
    const days = (row.expiresAt!.getTime() - row.accessStartedAt!.getTime()) / 86_400_000;
    expect(days).toBeCloseTo(3, 1);

    // A second viewer signing in later does not move the window.
    await signIn(a, "ben@client.test");
    const [again] = await db.select().from(quote).where(eq(quote.id, a.id));
    expect(again.expiresAt).toEqual(row.expiresAt);

    const later = new Date(row.expiresAt!.getTime() + 1000);
    expect((await getAccess(deps, { token: a.token, headers }, later)).state).toBe("expired");
  });

  it("limits code requests: per address openly, per listed email silently", async () => {
    // A listed email: every request is "accepted", but only three codes go out.
    for (let i = 0; i <= LIMITS.requestPerEmail; i++) await codeFor(a, "ana@client.test");
    expect(outbox).toHaveLength(LIMITS.requestPerEmail);
    const requested = await events(a.id, "code_requested");
    expect(requested.filter((e) => e.meta?.limited)).toHaveLength(1);

    // Unlisted emails and unknown tokens are not counted at all, so nobody can
    // use this page to spend a stranger's budget or fill the table.
    for (let i = 0; i < 5; i++) {
      await codeFor(a, "stranger@else.test");
      await codeFor({ token: newQuoteToken() }, "ben@client.test");
    }
    const keys = await db.execute<{ key: string }>(sql`select key from quote_rate_limit`);
    expect(keys.rows.filter((r) => r.key.includes("stranger") || r.key.includes("ben@"))).toEqual([]);
    expect(await codeFor(a, "ben@client.test")).toMatch(/^\d{6}$/);

    // One address is told to stop, before any email counter is touched.
    const meta = from();
    let last = "";
    for (let i = 0; i <= LIMITS.requestPerIp; i++) {
      last = (await requestCode(deps, { token: b.token, email: "cy@other.test" }, meta)).status;
    }
    expect(last).toBe("limited");
    // No client address (not on Vercel): the per-address limit is skipped, not shared.
    for (let i = 0; i <= LIMITS.requestPerIp; i++) {
      last = (await requestCode(deps, { token: a.token, email: `p${i}@x.test` }, { ip: null, userAgent: null })).status;
    }
    expect(last).toBe("accepted");
  });

  it("limits code checks per listed email, per window and per day", async () => {
    const wrong = (email: string, row: QuoteRow = a) =>
      verifyCode(deps, { token: row.token, email, code: "000000", consent: true }, from());
    for (let i = 0; i < LIMITS.verifyPerEmail; i++) expect((await wrong("ana@client.test")).status).toBe("invalid");
    expect((await wrong("ana@client.test")).status).toBe("limited");

    // A new window does not reset the daily count.
    await db.execute(sql`delete from quote_rate_limit where key = 'verify:email:ana@client.test'`);
    await db.execute(
      sql`update quote_rate_limit set count = ${LIMITS.verifyPerEmailDaily} where key = 'verify-day:email:ana@client.test'`
    );
    expect((await wrong("ana@client.test")).status).toBe("limited");

    // Without the quote's address, nobody can run down a viewer's budget.
    for (let i = 0; i <= LIMITS.verifyPerEmail; i++) {
      expect((await wrong("cy@other.test", a)).status).toBe("invalid");
    }
    const headers = await signIn(b, "cy@other.test");
    expect((await getAccess(deps, { token: b.token, headers })).state).toBe("open");
  });

  it("rejects malformed input before touching anything", async () => {
    expect((await requestCode(deps, { token: a.token, email: "not-an-email" }, from())).status).toBe(
      "invalid"
    );
    const bad = await verifyCode(
      deps,
      { token: a.token, email: "ana@client.test", code: "12345", consent: true },
      from()
    );
    expect(bad.status).toBe("invalid");
  });

  /* ── Staff ──────────────────────────────────────────────────────────────── */

  const STAFF = parseStaffEmails("Lee@corplabs.test, may@corplabs.test");

  async function staffCode(email: string): Promise<string | null> {
    const before = outbox.length;
    const result = await requestStaffCode(deps, STAFF, { email }, from());
    expect(result.status).toBe("accepted");
    if (result.status === "accepted") await result.deliver();
    const mail = outbox[before];
    return mail ? /(\d{6})/.exec(mail.subject)![1] : null;
  }

  async function staffSignIn(email: string): Promise<Headers> {
    const code = await staffCode(email);
    const result = await verifyStaffCode(deps, STAFF, { email, code }, from());
    expect(result.status).toBe("ok");
    return new Headers({ cookie: result.status === "ok" ? result.setCookie!.split(";")[0] : "" });
  }

  it("only allowlisted emails get a staff code, with the same result for all", async () => {
    expect(await staffCode("lee@corplabs.test")).toMatch(/^\d{6}$/);
    expect(await staffCode("stranger@else.test")).toBeNull();
    // A client's viewer is not staff.
    expect(await staffCode("ana@client.test")).toBeNull();
    expect(outbox).toHaveLength(1);
  });

  it("a staff session passes the staff gate; nobody else does", async () => {
    const headers = await staffSignIn("LEE@corplabs.test");
    expect(await getStaff(deps, STAFF, headers)).toBe("lee@corplabs.test");
    expect(await getStaff(deps, STAFF, new Headers())).toBeNull();
    // A viewer's session is a real session, but not a staff one.
    const viewer = await signIn(a, "ana@client.test");
    expect(await getStaff(deps, STAFF, viewer)).toBeNull();
    // Taken off the allowlist: out on the next request.
    expect(await getStaff(deps, parseStaffEmails("may@corplabs.test"), headers)).toBeNull();
    expect(await getStaff(deps, parseStaffEmails(undefined), headers)).toBeNull();
  });

  it("a staff session is honoured for 12 hours", async () => {
    const headers = await staffSignIn("lee@corplabs.test");
    const at = (seconds: number) => new Date(Date.now() + seconds * 1000);
    expect(await getStaff(deps, STAFF, headers, at(STAFF_SESSION_SECONDS - 60))).not.toBeNull();
    expect(await getStaff(deps, STAFF, headers, at(STAFF_SESSION_SECONDS + 60))).toBeNull();
  });

  it("a wrong or unlisted staff code fails", async () => {
    const code = (await staffCode("lee@corplabs.test"))!;
    const wrong = code === "000000" ? "111111" : "000000";
    const bad = await verifyStaffCode(deps, STAFF, { email: "lee@corplabs.test", code: wrong }, from());
    expect(bad.status).toBe("invalid");
    // A viewer's valid code does not open the staff side.
    const viewerCode = await codeFor(a, "ana@client.test");
    const notStaff = await verifyStaffCode(deps, STAFF, { email: "ana@client.test", code: viewerCode }, from());
    expect(notStaff.status).toBe("invalid");
  });

  it("staff can add a viewer, who can then sign in", async () => {
    expect(await codeFor(a, "new@client.test")).toBeNull();
    expect(await addViewer(db, { quoteId: a.id, email: " New@Client.test", by: "lee@corplabs.test" }, from())).toBe("ok");
    expect(await addViewer(db, { quoteId: a.id, email: "new@client.test", by: "lee@corplabs.test" }, from())).toBe("exists");
    expect(await addViewer(db, { quoteId: a.id, email: "nope", by: "lee@corplabs.test" }, from())).toBe("invalid");
    const headers = await signIn(a, "new@client.test");
    expect((await getAccess(deps, { token: a.token, headers })).state).toBe("open");
    const [added] = await events(a.id, "viewer_added");
    expect(added.meta).toEqual({ by: "lee@corplabs.test" });
  });

  it("staff can remove a viewer; adding them back needs consent again", async () => {
    const headers = await signIn(a, "ana@client.test");
    const by = "lee@corplabs.test";
    expect(await removeViewer(db, { quoteId: a.id, email: "ana@client.test", by }, from())).toBe("ok");
    expect((await getAccess(deps, { token: a.token, headers })).state).toBe("gate");
    expect(await removeViewer(db, { quoteId: a.id, email: "ana@client.test", by }, from())).toBe("missing");
    expect(await events(a.id, "viewer_removed")).toHaveLength(1);

    expect(await addViewer(db, { quoteId: a.id, email: "ana@client.test", by }, from())).toBe("ok");
    // The old session is still valid, but the consent was reset.
    expect((await getAccess(deps, { token: a.token, headers })).state).toBe("gate");
    const again = await signIn(a, "ana@client.test");
    expect((await getAccess(deps, { token: a.token, headers: again })).state).toBe("open");
  });

  it("lists quotes with viewer counts and reads one with its log", async () => {
    await removeViewer(db, { quoteId: a.id, email: "ben@client.test", by: "x" }, from());
    const list = await listQuotes(db);
    expect(list).toHaveLength(2);
    expect(list.find((r) => r.quote.id === a.id)!.viewers).toBe(1);
    const detail = (await getQuoteDetail(db, a.id))!;
    expect(detail.viewers).toHaveLength(2);
    expect(detail.events.map((e) => e.type)).toContain("created");
    expect(await getQuoteDetail(db, "not-a-uuid")).toBeNull();
  });

  /* ── Lifecycle ──────────────────────────────────────────────────────────── */

  const NOTIFY = ["desk@corplabs.test", "lee@corplabs.test"];
  const ask = (headers: Headers, row: QuoteRow = a) => ({
    token: row.token,
    headers,
    notify: NOTIFY,
    staffUrl: (id: string) => `https://site.test/staff/quotes/${id}`,
  });

  it("notifies QUOTE_NOTIFY_EMAILS, or all staff when it is empty", () => {
    const staff = new Set(["lee@corplabs.test"]);
    expect(parseNotifyEmails("Desk@Corplabs.test, desk@corplabs.test", staff)).toEqual(["desk@corplabs.test"]);
    expect(parseNotifyEmails("", staff)).toEqual(["lee@corplabs.test"]);
    expect(parseNotifyEmails(undefined, new Set())).toEqual([]);
  });

  it("Start discovery emails staff once and is logged", async () => {
    const headers = await signIn(a, "ana@client.test");
    outbox.length = 0;
    expect(await requestDiscovery(deps, ask(headers), from())).toBe("sent");
    expect(outbox.map((m) => m.to)).toEqual(NOTIFY);
    expect(outbox[0].subject).toBe("Sample Client Sdn Bhd: ana@client.test wants to start discovery");
    // 3 weeks at RM 4,000 a week.
    expect(outbox[0].text).toContain("3 weeks, RM 12,000");
    expect(outbox[0].text).toContain(`https://site.test/staff/quotes/${a.id}`);
    expect(outbox[0].text).toContain(a.publicId);

    expect(await requestDiscovery(deps, ask(headers), from())).toBe("already");
    expect(outbox).toHaveLength(2);
    expect(await events(a.id, "discovery_requested")).toHaveLength(1);
    expect(await viewerRequests(db, a, "ana@client.test")).toEqual({ extension: false, discovery: true });
    // Another viewer of the same quote can still ask.
    expect((await viewerRequests(db, a, "ben@client.test")).discovery).toBe(false);
  });

  it("the buttons do nothing for a stranger, another quote's viewer, or the wrong state", async () => {
    const headers = await signIn(a, "ana@client.test");
    outbox.length = 0;
    expect(await requestDiscovery(deps, ask(new Headers()), from())).toBe("gate");
    expect(await requestDiscovery(deps, ask(headers, b), from())).toBe("gate");
    // More time is only for an expired quote.
    expect(await requestMoreTime(deps, ask(headers), from())).toBe("gate");
    await closeQuote(db, { quoteId: a.id, by: "lee@corplabs.test" }, from());
    expect(await requestDiscovery(deps, ask(headers), from())).toBe("gate");
    expect(outbox).toHaveLength(0);
    expect(await events(a.id, "discovery_requested")).toHaveLength(0);
  });

  it("an expired quote: ask for more time, staff reopen, the viewer is told", async () => {
    const headers = await signIn(a, "ana@client.test");
    expect(await closeQuote(db, { quoteId: a.id, by: "lee@corplabs.test" }, from())).toBe("ok");
    expect((await getAccess(deps, { token: a.token, headers })).state).toBe("expired");
    expect(await events(a.id, "closed")).toHaveLength(1);

    outbox.length = 0;
    expect(await requestMoreTime(deps, ask(headers), from())).toBe("sent");
    expect(outbox.map((m) => m.to)).toEqual(NOTIFY);
    expect(outbox[0].subject).toBe("Sample Client Sdn Bhd: ana@client.test asked for more time");
    expect(await requestMoreTime(deps, ask(headers), from())).toBe("already");
    expect(outbox).toHaveLength(2);
    const [closed] = await db.select().from(quote).where(eq(quote.id, a.id));
    expect((await viewerRequests(db, closed, "ana@client.test")).extension).toBe(true);

    outbox.length = 0;
    expect(await reopenQuote(deps, { quoteId: a.id, days: 5, by: "lee@corplabs.test" }, from())).toBe("ok");
    const [row] = await db.select().from(quote).where(eq(quote.id, a.id));
    expect((row.expiresAt!.getTime() - Date.now()) / 86_400_000).toBeCloseTo(5, 1);
    expect((await getAccess(deps, { token: a.token, headers })).state).toBe("open");
    // Only the viewer who asked is emailed, and the email names no client.
    expect(outbox.map((m) => m.to)).toEqual(["ana@client.test"]);
    expect(outbox[0].text).not.toContain("Sample");
    const [reopened] = await events(a.id, "reopened");
    expect(reopened.meta).toEqual({ days: 5, told: ["ana@client.test"] });

    // After it expires again the viewer can ask again.
    await closeQuote(db, { quoteId: a.id, by: "lee@corplabs.test" }, from());
    const [again] = await db.select().from(quote).where(eq(quote.id, a.id));
    expect((await viewerRequests(db, again, "ana@client.test")).extension).toBe(false);
    expect(await requestMoreTime(deps, ask(headers), from())).toBe("sent");
  });

  it("reopening needs a sign-in to have happened and 1 to 30 whole days", async () => {
    const by = "lee@corplabs.test";
    expect(await reopenQuote(deps, { quoteId: a.id, days: 3, by }, from())).toBe("unopened");
    expect(await closeQuote(db, { quoteId: a.id, by }, from())).toBe("unopened");
    await signIn(a, "ana@client.test");
    for (const days of [0, 31, 2.5, NaN]) {
      expect(await reopenQuote(deps, { quoteId: a.id, days, by }, from())).toBe("range");
    }
    expect(await reopenQuote(deps, { quoteId: "not-a-uuid", days: 3, by }, from())).toBe("missing");
    expect(await reopenQuote(deps, { quoteId: a.id, days: 30, by }, from())).toBe("ok");
    // Still open, so nobody had asked and nobody is emailed.
    expect((await events(a.id, "reopened"))[0].meta).toEqual({ days: 30, told: [] });
  });

  it("a request is logged as not notified when no email goes out, and can be retried", async () => {
    const headers = await signIn(a, "ana@client.test");
    const failing = { ...deps, sendMail: async () => Promise.reject(new Error("mail down")) };
    expect(await requestDiscovery(failing, ask(headers), from())).toBe("failed");
    expect(await requestDiscovery(deps, { ...ask(headers), notify: [] }, from())).toBe("failed");
    const logged = await events(a.id, "discovery_requested");
    expect(logged.map((e) => e.meta?.notified)).toEqual([false, false]);
    expect((await viewerRequests(db, a, "ana@client.test")).discovery).toBe(false);
    expect(await requestDiscovery(deps, ask(headers), from())).toBe("sent");
  });

  it("limits how often a viewer can press the buttons", async () => {
    const headers = await signIn(a, "ana@client.test");
    const failing = { ...deps, sendMail: async () => Promise.reject(new Error("mail down")) };
    for (let i = 0; i < VIEWER_ACTION_LIMIT; i++) {
      expect(await requestDiscovery(failing, ask(headers), from())).toBe("failed");
    }
    expect(await requestDiscovery(deps, ask(headers), from())).toBe("limited");
  });
});
