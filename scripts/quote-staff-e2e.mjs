/**
 * End-to-end check of the staff pages, in a real browser: sign in as staff,
 * create a quote, manage its viewers, open it as a viewer, read the log, then
 * the lifecycle: Start discovery, ending access, Request more time, reopening.
 *
 *   QUOTE_E2E_BASE=http://localhost:3010 \
 *   QUOTE_E2E_STAFF=lee@corplabs.test \
 *   QUOTE_E2E_MAIL_FILE=/path/to/mail.jsonl \
 *   node scripts/quote-staff-e2e.mjs
 *
 * The server must run with STAFF_EMAILS containing that address and
 * QUOTE_EMAIL_CAPTURE_FILE pointing at the same file. Use a fresh database:
 * each run signs in for real and spends rate-limit budget.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.QUOTE_E2E_BASE;
const staffEmail = process.env.QUOTE_E2E_STAFF;
const mailFile = process.env.QUOTE_E2E_MAIL_FILE;
const shots = process.env.QUOTE_E2E_SHOTS;
if (!base || !staffEmail || !mailFile) throw new Error("Set QUOTE_E2E_BASE, QUOTE_E2E_STAFF and QUOTE_E2E_MAIL_FILE.");

const mails = () =>
  existsSync(mailFile)
    ? readFileSync(mailFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))
    : [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function codeAfter(count, to) {
  for (let i = 0; i < 50; i++) {
    const all = mails();
    if (all.length > count) {
      const mail = all[all.length - 1];
      assert.equal(mail.to, to);
      return /\d{6}/.exec(mail.subject)[0];
    }
    await sleep(100);
  }
  throw new Error(`No code arrived for ${to}.`);
}
/** Waits for an email sent after `count` whose subject matches. */
async function mailAfter(count, subject) {
  for (let i = 0; i < 50; i++) {
    const mail = mails().slice(count).find((m) => subject.test(m.subject));
    if (mail) return mail;
    await sleep(100);
  }
  throw new Error(`No email matching ${subject} arrived.`);
}
let passed = 0;
const step = async (name, fn) => {
  await fn();
  passed++;
  console.log(`  ok  ${name}`);
};
const shot = (page, name) => (shots ? page.screenshot({ path: path.join(shots, name), fullPage: true }) : null);

/** Fills the sign-in form on whatever page shows it. */
async function signIn(page, email, { consent = false } = {}) {
  const before = mails().length;
  await page.fill('input[name="email"]', email);
  await page.click('button[type="submit"]');
  await page.waitForSelector('input[name="code"]');
  const code = await codeAfter(before, email);
  await page.fill('input[name="code"]', code);
  if (consent) await page.check('input[name="consent"]');
  await page.click(".gate-button");
}

const browser = await chromium.launch({ executablePath: process.env.QUOTE_E2E_CHROMIUM || undefined });
try {
  const staffContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await staffContext.newPage();

  await step("staff pages show only a sign-in screen to a stranger", async () => {
    for (const p of ["/staff", "/staff/quotes", "/staff/quotes/new", "/staff/quotes/00000000-0000-4000-8000-000000000000"]) {
      const res = await fetch(base + p, { redirect: "follow" });
      const html = await res.text();
      assert.ok(html.includes("Staff sign-in"), `${p} is not the sign-in screen`);
      assert.ok(!/CPL-\d|New quote|Viewer emails/.test(html), `${p} shows staff content`);
      assert.match(res.headers.get("x-robots-tag") ?? "", /noindex/);
    }
  });

  await page.goto(`${base}/staff/quotes`);
  await step("an address that is not staff gets no code", async () => {
    const before = mails().length;
    await page.fill('input[name="email"]', "stranger@elsewhere.test");
    await page.click('button[type="submit"]');
    await page.waitForSelector('input[name="code"]');
    assert.equal(await page.locator('input[name="consent"]').count(), 0, "staff sign-in asks for consent");
    await sleep(1500);
    assert.equal(mails().length, before);
    await page.click('button[name="restart"]');
    await page.waitForSelector('input[name="email"]:not([type="hidden"])');
  });

  await step("a staff address signs in and sees the list", async () => {
    await signIn(page, staffEmail);
    await page.waitForSelector(".staff-main h1");
    assert.equal(await page.locator(".staff-main h1").textContent(), "Quotes");
    assert.match(await page.locator(".staff-nav").textContent(), new RegExp(staffEmail));
  });

  await step("picking a package fills its row, and the notes follow the figures", async () => {
    await page.goto(`${base}/staff/quotes/new`);
    await page.fill("#discoveryWeeks", "2");
    assert.equal(await page.inputValue('input[name="presetLabel0"]'), "Pilot");
    assert.equal(await page.inputValue('input[name="presetBuild0"]'), "38,000");
    assert.equal(await page.inputValue('input[name="presetBuild2"]'), "198,000");
    const cap = page.locator("#capNote-preview p");
    const timeline = page.locator("#timelineNote-preview p");
    assert.match(await cap.textContent(), /pilot stays at RM 46,000 and the full system will not exceed RM 206,000/);
    assert.match(await timeline.textContent(), /2 weeks of discovery/);

    // Custom keeps manual entry; "None" empties a row.
    await page.selectOption('select[name="presetPick2"]', "");
    assert.equal(await page.inputValue('input[name="presetBuild2"]'), "");
    await page.selectOption('select[name="presetPick1"]', "custom");
    await page.fill('input[name="presetLabel1"]', "Full system");
    await page.fill('input[name="presetBuild1"]', "150000");
    assert.match(await cap.textContent(), /RM 46,000 and the full system will not exceed RM 158,000/);
    await page.selectOption('select[name="presetPick1"]', "full-low");
    assert.equal(await page.inputValue('input[name="presetBuild1"]'), "128,000");
    await page.selectOption('select[name="presetPick1"]', "custom");
    await page.fill('input[name="presetLabel1"]', "Full system");
    await page.fill('input[name="presetBuild1"]', "150000");

    // Templates rewrite the timeline; one that needs a second estimate says so.
    const both = await timeline.textContent();
    await page.selectOption('select[name="timelineTemplate"]', "pilot-only");
    const pilotOnly = await timeline.textContent();
    assert.notEqual(pilotOnly, both);
    await page.selectOption('select[name="timelineTemplate"]', "single-build");
    assert.notEqual(await timeline.textContent(), pilotOnly);
    await page.selectOption('select[name="timelineTemplate"]', "pilot-then-full");
    await page.selectOption('select[name="presetPick1"]', "");
    assert.match(await timeline.textContent(), /needs/i);
    assert.match(await cap.textContent(), /RM 46,000/);
    await page.selectOption('select[name="presetPick1"]', "custom");
    await page.fill('input[name="presetLabel1"]', "Full system");
    await page.fill('input[name="presetBuild1"]', "150000");
  });
  await shot(page, "staff-form-picks.png");

  await step("the form refuses bad input and keeps what was typed", async () => {
    await page.fill("#clientName", "Borneo Timber Sdn Bhd");
    await page.fill("#project", "Yard Tracker");
    await page.fill("#viewerEmails", "ana@borneo.test, not-an-email");
    // "Edit manually" starts from the written note; an empty one is refused.
    await page.check('input[name="timelineNoteManual"]');
    assert.match(await page.inputValue("#timelineNote"), /2 weeks of discovery/);
    await page.fill("#timelineNote", "");
    await page.fill('input[name="presetBuild0"]', "20000");
    await page.click(".staff-form > .gate-button");
    await page.waitForSelector(".staff-form > .gate-error");
    const errors = await page.locator(".staff-field .gate-error").allTextContents();
    assert.equal(errors.length, 3, `expected 3 field errors, got: ${errors.join(" | ")}`);
    assert.equal(await page.inputValue("#clientName"), "Borneo Timber Sdn Bhd");
    assert.equal(await page.inputValue('input[name="presetBuild0"]'), "20000");
    assert.equal(await page.inputValue('input[name="presetLabel1"]'), "Full system");
    assert.equal(new URL(page.url()).pathname, "/staff/quotes/new");
  });
  await shot(page, "staff-form.png");

  let quoteUrl;
  let quoteId;
  await step("a valid form creates the quote and shows its private link", async () => {
    await page.fill("#viewerEmails", "ana@borneo.test\nben@borneo.test");
    await page.fill('input[name="presetBuild0"]', "45,000");
    await page.fill("#timelineNote", "About 7 weeks.");
    assert.match(await page.locator("#capNote-preview p").textContent(), /RM 53,000 and the full system will not exceed RM 158,000/);
    await page.click(".staff-form > .gate-button");
    await page.waitForURL(/\/staff\/quotes\/[0-9a-f-]{36}$/);
    quoteId = page.url().split("/").pop();
    assert.match(await page.locator(".staff-main h1").textContent(), /Borneo Timber Sdn Bhd · Yard Tracker/);
    assert.match(await page.locator(".sec-lead").textContent(), /CPL-\d{4}-\d{4} · Not opened yet/);
    quoteUrl = await page.locator(".staff-link input").first().inputValue();
    assert.match(quoteUrl, new RegExp(`^${base}/q/[A-Za-z0-9_-]{43}$`));
    assert.match(await page.locator("#log-h + p + .scroll").textContent(), /Quote created/);
  });

  await step("staff can add and remove viewers", async () => {
    await page.fill("#add-viewer", "cy@borneo.test");
    await page.click(".staff-add .gate-button");
    await page.waitForSelector('th:text-is("cy@borneo.test")');
    await page.fill("#add-viewer", "cy@borneo.test");
    await page.click(".staff-add .gate-button");
    await page.waitForSelector(".staff-add .gate-error");
    assert.match(await page.locator(".staff-add .gate-error").textContent(), /already on the list/);
    await page.locator("tr", { hasText: "ben@borneo.test" }).locator("button").click();
    await page.waitForSelector("tr.staff-removed");
    assert.match(await page.locator("tr.staff-removed").textContent(), /ben@borneo\.test/);
  });

  const viewerContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const viewer = await viewerContext.newPage();
  await step("a removed viewer gets no code; a listed one opens the quote", async () => {
    await viewer.goto(quoteUrl);
    const before = mails().length;
    await viewer.fill('input[name="email"]', "ben@borneo.test");
    await viewer.click('button[type="submit"]');
    await viewer.waitForSelector('input[name="code"]');
    await sleep(1500);
    assert.equal(mails().length, before, "a removed viewer was sent a code");
    await viewer.click('button[name="restart"]');
    await viewer.waitForSelector('input[name="email"]:not([type="hidden"])');

    await signIn(viewer, "cy@borneo.test", { consent: true });
    await viewer.waitForSelector("#at-price");
    // 2 weeks of discovery is RM 8,000; the first preset is RM 45,000.
    assert.equal(await viewer.locator("#at-price").textContent(), "RM 53,000");
    assert.match(await viewer.locator(".hero").textContent(), /Prepared for Borneo Timber Sdn Bhd/);
    assert.match(await viewer.locator(".hero h1").textContent(), /<Yard Tracker>/);
    assert.equal(await viewer.locator("#presets button").count(), 2);
    assert.match(await viewer.locator("#amount-help").textContent(), /RM 53,000 and RM 158,000/);
    const faq = await viewer.locator('section[aria-labelledby="faq-h"]').textContent();
    assert.ok(faq.includes("the pilot stays at RM 53,000 and the full system will not exceed RM 158,000, discovery included.") && faq.includes("About 7 weeks."));
    const svg = decodeURIComponent(await viewer.locator("#wm").evaluate((el) => getComputedStyle(el).backgroundImage));
    assert.ok(svg.includes("cy@borneo.test"));
  });

  await step("a viewer's session does not open the staff pages", async () => {
    await viewer.goto(`${base}/staff/quotes/${quoteId}`);
    assert.equal(await viewer.locator(".gate-card h1").textContent(), "Staff sign-in");
    assert.equal(await viewer.locator(".staff-main").count(), 0);
  });

  await step("the log and the status show what the viewer did", async () => {
    await page.reload();
    const log = await page.locator(".staff-log").textContent();
    for (const label of ["Viewed", "Signed in", "Confidentiality accepted", "Code sent", "Viewer removed", "Viewer added", "Not on the viewer list"]) {
      assert.ok(log.includes(label), `log lacks "${label}"`);
    }
    assert.match(await page.locator(".sec-lead").textContent(), /Open until/);
    const row = page.locator("tr", { hasText: "cy@borneo.test" }).first();
    assert.ok(!(await row.textContent()).includes("Not yet"), "consent time is missing");
    await page.goto(`${base}/staff/quotes`);
    assert.match(await page.locator("tbody tr").first().textContent(), /Borneo Timber Sdn Bhd.*Yard Tracker.*2/);
  });
  await shot(page, "staff-list.png");
  await page.goto(`${base}/staff/quotes/${quoteId}`);
  await shot(page, "staff-detail.png");

  await step("Start discovery emails staff and can be pressed once", async () => {
    await viewer.goto(quoteUrl);
    const before = mails().length;
    await viewer.click(".start .gate-button");
    await viewer.waitForSelector(".start .gate-notice");
    const mail = await mailAfter(before, /wants to start discovery/);
    assert.equal(mail.to, staffEmail);
    assert.match(mail.subject, /^Borneo Timber Sdn Bhd: cy@borneo\.test/);
    assert.ok(mail.text.includes(`${base}/staff/quotes/${quoteId}`), "the email lacks the staff link");
    assert.ok(mail.text.includes("2 weeks, RM 8,000"));
    await viewer.reload();
    assert.equal(await viewer.locator(".start .gate-button").count(), 0);
    assert.match(await viewer.locator(".start .gate-notice").textContent(), /already told us/);
  });
  await shot(viewer, "viewer-start.png");

  await step("staff see the request and can end access; the viewer then sees no figures", async () => {
    await page.reload();
    assert.match(await page.locator(".staff-flag").textContent(), /cy@borneo\.test asked to start discovery/);
    await page.click('button:text-is("End access now")');
    await page.waitForSelector('.sec-lead:has-text("Expired")');
    const res = await viewer.goto(quoteUrl);
    const html = await res.text();
    assert.equal(await viewer.locator(".gate-card h1").textContent(), "Your access to this estimate has ended");
    assert.ok(!/RM \d|Borneo|Yard Tracker|CPL-\d/.test(html), "the expired screen leaks quote data");
  });

  await step("Request more time emails staff once", async () => {
    const before = mails().length;
    await viewer.click(".request .gate-button");
    await viewer.waitForSelector(".request .gate-notice");
    const mail = await mailAfter(before, /asked for more time/);
    assert.equal(mail.to, staffEmail);
    await viewer.reload();
    assert.equal(await viewer.locator(".request .gate-button").count(), 0);
    assert.match(await viewer.locator(".request .gate-notice").textContent(), /already asked/);
  });
  await shot(viewer, "viewer-expired.png");

  await step("staff reopen the quote; the viewer is emailed and gets back in", async () => {
    await page.reload();
    assert.match(await page.locator(".staff-flag").first().textContent(), /cy@borneo\.test asked for more time/);
    await shot(page, "staff-expired.png");
    await page.fill("#reopen-days", "99");
    await page.click('button:text-is("Reopen")');
    await page.waitForSelector(".staff-window .gate-error");
    const before = mails().length;
    await page.fill("#reopen-days", "2");
    await page.click('button:text-is("Reopen")');
    await page.waitForSelector('.sec-lead:has-text("Open until")');
    const mail = await mailAfter(before, /open again/);
    assert.equal(mail.to, "cy@borneo.test");
    assert.ok(!/Borneo|\/q\//.test(mail.text), "the reopen email names the client or carries the link");
    await viewer.goto(quoteUrl);
    assert.equal(await viewer.locator("#at-price").textContent(), "RM 53,000");
    const log = await page.locator(".staff-log").textContent();
    for (const label of ["Reopened", "Asked for more time", "Access ended by staff", "Saw the expired screen", "Asked to start discovery"]) {
      assert.ok(log.includes(label), `log lacks "${label}"`);
    }
  });

  await step("removing a signed-in viewer shuts them out at once", async () => {
    await page.locator("tr", { hasText: "cy@borneo.test" }).first().locator("button").click();
    await page.waitForSelector("tr.staff-removed >> nth=1");
    await viewer.goto(quoteUrl);
    assert.equal(await viewer.locator("#at-price").count(), 0);
    assert.equal(await viewer.locator(".gate-card h1").textContent(), "This estimate is private");
  });

  await step("signing out closes the staff pages", async () => {
    await page.click('.staff-nav button[type="submit"]');
    await page.waitForSelector(".gate-card");
    await page.goto(`${base}/staff/quotes/${quoteId}`);
    assert.equal(await page.locator(".gate-card h1").textContent(), "Staff sign-in");
  });

  console.log(`\n${passed} checks passed.`);
} finally {
  await browser.close();
}
