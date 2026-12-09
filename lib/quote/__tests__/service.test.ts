import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAuth } from "@/lib/quote/auth";
import { createDb, type QuoteDb } from "@/lib/quote/db/client";
import { quote, quoteEvent, quoteViewer, verification } from "@/lib/quote/db/schema";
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

  it("limits code requests per email and per address", async () => {
    const meta = from();
    for (let i = 0; i < LIMITS.requestPerEmail; i++) {
      const r = await requestCode(deps, { token: a.token, email: "ana@client.test" }, from());
      expect(r.status).toBe("accepted");
    }
    const fourth = await requestCode(deps, { token: a.token, email: "ana@client.test" }, from());
    expect(fourth.status).toBe("limited");
    // The same limit applies to an unlisted email, so it reveals nothing.
    for (let i = 0; i < LIMITS.requestPerEmail; i++) {
      await requestCode(deps, { token: a.token, email: "stranger@else.test" }, from());
    }
    const stranger = await requestCode(deps, { token: a.token, email: "stranger@else.test" }, from());
    expect(stranger.status).toBe("limited");

    let last = "";
    for (let i = 0; i <= LIMITS.requestPerIp; i++) {
      last = (await requestCode(deps, { token: a.token, email: `p${i}@x.test` }, meta)).status;
    }
    expect(last).toBe("limited");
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
});
