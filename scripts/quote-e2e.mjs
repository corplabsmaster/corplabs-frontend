/**
 * End-to-end check of a quote page, in a real browser.
 *
 *   QUOTE_E2E_URL=http://localhost:3010/q/<token> \
 *   QUOTE_E2E_EMAIL=viewer@client.test \
 *   QUOTE_E2E_MAIL_FILE=/path/to/mail.jsonl \
 *   node scripts/quote-e2e.mjs
 *
 * Needs a running server started with QUOTE_EMAIL_CAPTURE_FILE pointing at the
 * same file, and the sample quote seeded (`npm run quote:seed -- <email>`) and
 * not yet opened. It signs in for real, so each run spends rate-limit budget:
 * run it against a fresh database.
 *
 * Besides the gate, it opens docs/reference/fee-calculator.html next to the
 * page and compares every figure, in several slider positions.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const url = process.env.QUOTE_E2E_URL;
const email = process.env.QUOTE_E2E_EMAIL;
const mailFile = process.env.QUOTE_E2E_MAIL_FILE;
const shots = process.env.QUOTE_E2E_SHOTS;
if (!url || !email || !mailFile) throw new Error("Set QUOTE_E2E_URL, QUOTE_E2E_EMAIL and QUOTE_E2E_MAIL_FILE.");

const mails = () =>
  existsSync(mailFile)
    ? readFileSync(mailFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))
    : [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function nextMail(count) {
  for (let i = 0; i < 50; i++) {
    const all = mails();
    if (all.length > count) return all[all.length - 1];
    await sleep(100);
  }
  return null;
}
const done = [];
const step = async (name, fn) => {
  await fn();
  done.push(name);
  console.log(`  ok  ${name}`);
};

/** Every element the reference fills by id. The port keeps the same ids. */
const IDS = [
  "disc-fee", "disc-len", "disc-help", "disc-min", "disc-max", "at-price", "at-price-how",
  "at-build-w", "at-build-after", "at-ready", "range-min", "range-max", "amount-help",
  "o1-dev", "o1-how", "o1-month", "o1-first", "o2-dev", "o2-how", "o2-month", "o2-first",
  "o3-month", "o3-how", "o3-deposit", "o3-first", "b1-dev", "b2-dev",
  ...[1, 2, 3, 4, 5].flatMap((y) => [`b1-y${y}`, `b2-y${y}`, `b3-y${y}`]),
  "b1-t3", "b2-t3", "b3-t3", "b1-t5", "b2-t5", "b3-t5",
  "line-a", "line-a-how", "line-b", "line-b-how", "line-total", "dep", "dep-note", "pay-free",
  "pay-term", "pay-fee", "fee-after", "use-line", "pay-total", "pay-total-how",
  ...[0, 12, 24, 36].flatMap((m) => [`bo-${m}`, `sh-${m}`]),
  "discs", "presets", "ex-rows",
];
const SECTIONS = ["opt-h", "bud-h", "plan-h", "train-h", "faq-h", "terms-h"];

const readFigures = (page) =>
  page.evaluate(
    ({ ids, sections }) => {
      const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();
      const out = {};
      for (const id of ids) out[id] = clean(document.getElementById(id)?.textContent);
      // disc-help: the reference keeps the fixed sentence outside the element.
      out["disc-help"] = clean(document.getElementById("disc-help")?.closest("p")?.textContent);
      // Whole sections are compared word for word; markup whitespace is not wording.
      const words = (s) => (s ?? "").replace(/\s+/g, "");
      for (const id of sections) {
        out[`section:${id}`] = words(document.querySelector(`section[aria-labelledby="${id}"]`)?.textContent);
      }
      out.hero = words(document.querySelector(".hero")?.textContent);
      out.top = words(document.querySelector(".top")?.textContent);
      out.foot = words(document.querySelector(".foot")?.textContent);
      out.amount = document.getElementById("amount").value;
      return out;
    },
    { ids: IDS, sections: SECTIONS }
  );

/** Size and type of every figure, heading, card and section, for comparing two pages. */
const readLayout = (page) =>
  page.evaluate(
    ({ ids, sections }) => {
      const out = {};
      const add = (key, el) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const c = getComputedStyle(el);
        out[key] = {
          w: Math.round(r.width),
          h: Math.round(r.height),
          style: [c.fontFamily.split(",")[0], c.fontSize, c.fontWeight, c.lineHeight, c.color, c.backgroundColor].join(" "),
        };
      };
      for (const id of ids) add(`#${id}`, document.getElementById(id));
      // disc-help: the reference keeps the fixed sentence outside the element.
      add("#disc-help", document.getElementById("disc-help")?.closest("p"));
      for (const id of sections) add(`section:${id}`, document.querySelector(`section[aria-labelledby="${id}"]`));
      add("hero", document.querySelector(".hero"));
      add("top", document.querySelector(".top"));
      document.querySelectorAll(".card").forEach((el, i) => {
        // The closing "Start discovery" card is not in the reference.
        if (!el.classList.contains("start")) add(`card:${i}`, el);
      });
      document.querySelectorAll("h1, h2, h3").forEach((el, i) => {
        if (el.id !== "start-h") add(`heading:${i}`, el);
      });
      return out;
    },
    { ids: IDS, sections: SECTIONS }
  );

/** Moves both sliders the way a person would, in either page. */
const setInputs = (page, weeks, build) =>
  page.evaluate(
    ({ weeks, build }) => {
      const set = (id, value) => {
        const el = document.getElementById(id);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, String(value));
        el.dispatchEvent(new Event("input", { bubbles: true }));
      };
      set("disc-range", weeks);
      set("amount-range", build);
    },
    { weeks, build }
  );

// QUOTE_E2E_CHROMIUM: a Chromium binary to use instead of the one Playwright downloaded.
const browser = await chromium.launch({ executablePath: process.env.QUOTE_E2E_CHROMIUM || undefined });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));

  await step("signed-out response holds no quote data", async () => {
    const bogus = url.replace(/[^/]+$/, "A".repeat(43));
    const [real, fake] = await Promise.all([fetch(url), fetch(bogus)]);
    const [a, b] = await Promise.all([real.text(), fake.text()]);
    for (const needle of ["Sample Client", "Sample Project", "CPL-", "RM ", "discovery", "38,000", "termMonths"]) {
      assert.ok(!a.includes(needle), `signed-out page contains "${needle}"`);
    }
    assert.equal(a.length, b.length, "a real and an unknown token differ in size");
    assert.match(real.headers.get("x-robots-tag") ?? "", /noindex/);
    assert.match(real.headers.get("cache-control") ?? "", /no-store/);
    assert.equal(real.headers.get("referrer-policy"), "no-referrer");
    assert.equal(real.headers.get("set-cookie"), null);
    const rsc = await (await fetch(url, { headers: { RSC: "1" } })).text();
    assert.ok(!rsc.includes("Sample Client") && !rsc.includes("CPL-"), "RSC payload leaks");
  });

  await page.goto(url);
  await step("the gate is generic", async () => {
    assert.equal(await page.title(), "Private estimate | Corplabs");
    assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow, nocache");
    assert.equal(await page.locator("header nav, footer nav").count(), 0, "marketing chrome is showing");
  });
  if (shots) await page.screenshot({ path: path.join(shots, "gate.png") });

  await step("an unlisted email gets the same screen and no code", async () => {
    const before = mails().length;
    await page.fill('input[name="email"]', "stranger@elsewhere.test");
    await page.click('button[type="submit"]');
    await page.waitForSelector('input[name="code"]');
    const notice = await page.locator(".gate-notice").textContent();
    assert.match(notice, /If stranger@elsewhere\.test is on the list/);
    await sleep(1500);
    assert.equal(mails().length, before, "an unlisted email was sent a code");
    await page.fill('input[name="code"]', "123456");
    await page.check('input[name="consent"]');
    await page.click(".gate-button");
    await page.waitForSelector(".gate-error");
    await page.click('button[name="restart"]');
    await page.waitForSelector('input[name="email"]:not([type="hidden"])');
  });

  let code;
  await step("a listed email gets a code", async () => {
    const before = mails().length;
    await page.fill('input[name="email"]', email);
    await page.click('button[type="submit"]');
    await page.waitForSelector('input[name="code"]');
    assert.match(await page.locator(".gate-notice").textContent(), /is on the list/);
    const mail = await nextMail(before);
    assert.ok(mail, "no email arrived");
    assert.equal(mail.to, email);
    code = /\d{6}/.exec(mail.subject)[0];
  });
  if (shots) await page.screenshot({ path: path.join(shots, "code.png") });

  await step("the code is refused without the confidentiality tick", async () => {
    await page.fill('input[name="code"]', code);
    await page.click(".gate-button");
    await page.waitForSelector(".gate-error");
    assert.match(await page.locator(".gate-error").textContent(), /Tick the confidentiality statement/);
    assert.equal(await page.locator("#at-price").count(), 0);
  });

  await step("with the tick, the quote opens", async () => {
    await page.fill('input[name="code"]', code);
    await page.check('input[name="consent"]');
    await page.click(".gate-button");
    await page.waitForSelector("#at-price");
    assert.equal(await page.locator("#at-price").textContent(), "RM 50,000");
    assert.match(await page.locator(".hero").textContent(), /Prepared for Sample Client Sdn Bhd/);
  });

  let docId;
  await step("the watermark shows the viewer's email and the quote ID", async () => {
    docId = /CPL-\d{4}-\d{4}/.exec(await page.locator(".foot").textContent())[0];
    const image = await page.locator("#wm").evaluate((el) => getComputedStyle(el).backgroundImage);
    const svg = decodeURIComponent(image);
    assert.ok(svg.includes(email), "watermark lacks the viewer email");
    assert.ok(svg.includes(`ID ${docId} · Confidential`), "watermark lacks the quote ID");
    // Strong enough to read on a phone, and a tile small enough to repeat across one.
    assert.equal(Number(/fill-opacity="([\d.]+)"/.exec(svg)[1]), 0.14);
    assert.ok(Number(/width="(\d+)"/.exec(svg)[1]) <= 390, "one watermark tile is wider than a phone");
    assert.equal(svg.split(email).length - 1, 3, "the tile should hold a second, shifted row");
    assert.equal(await page.locator("html:has(.quote-protected)").count(), 1);
  });

  await step("copying is blocked outside the price box", async () => {
    const blocked = await page.evaluate(() => {
      const e = new Event("copy", { bubbles: true, cancelable: true });
      document.querySelector("h1").dispatchEvent(e);
      return e.defaultPrevented;
    });
    assert.ok(blocked);
    await page.waitForSelector(".toast.on");
    const allowed = await page.evaluate(() => {
      const e = new Event("copy", { bubbles: true, cancelable: true });
      document.getElementById("amount").dispatchEvent(e);
      return e.defaultPrevented;
    });
    assert.ok(!allowed, "copy is blocked inside the price box");
  });

  await step("figures and wording match the reference file", async () => {
    const ref = await context.newPage();
    await ref.goto(pathToFileURL(path.resolve("docs/reference/fee-calculator.html")).href);
    const positions = [[3, 38000], [1, 30000], [8, 38000], [3, 128000], [3, 198000], [12, 288000], [2, 75000]];
    for (const [weeks, build] of positions) {
      await setInputs(ref, weeks, build);
      await setInputs(page, weeks, build);
      const [want, got] = await Promise.all([readFigures(ref), readFigures(page)]);
      for (const key of Object.keys(want)) {
        // The reference is issued under its own document ID.
        const expected = want[key].replaceAll("CPL-SAMPLE-0001", docId);
        assert.equal(got[key], expected, `${key} at ${weeks} weeks, RM ${build}`);
      }
    }
    await ref.close();
  });

  await step("layout and type match the reference at desktop and phone widths", async () => {
    const ref = await context.newPage();
    await ref.goto(pathToFileURL(path.resolve("docs/reference/fee-calculator.html")).href);
    // Same position the wording check ended on; the next step relies on it.
    await setInputs(ref, 2, 75000);
    for (const width of [1280, 390]) {
      for (const p of [ref, page]) {
        await p.setViewportSize({ width, height: 900 });
        await p.evaluate(() => document.fonts.ready);
      }
      const [want, got] = await Promise.all([readLayout(ref), readLayout(page)]);
      const diffs = [];
      for (const key of Object.keys(want)) {
        const a = want[key];
        const b = got[key];
        if (!b) diffs.push(`${key}: missing`);
        else if (Math.abs(a.w - b.w) > 1 || Math.abs(a.h - b.h) > 1) diffs.push(`${key}: ${a.w}x${a.h} vs ${b.w}x${b.h}`);
        else if (a.style !== b.style) diffs.push(`${key}: ${a.style} vs ${b.style}`);
      }
      assert.deepEqual(diffs, [], `at ${width}px wide`);
      if (shots) {
        await ref.screenshot({ path: path.join(shots, `reference-${width}.png`), fullPage: true });
        await page.screenshot({ path: path.join(shots, `port-${width}.png`), fullPage: true });
        await page.screenshot({ path: path.join(shots, `port-${width}-screen.png`) });
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await ref.close();
  });

  await step("typing a build outside the range shows the hint and clamps", async () => {
    await page.fill("#amount", "999999");
    assert.match(await page.locator("#amount-hint").textContent(), /Showing RM 288,000/);
    // 2 weeks of discovery is still set from the comparison above: 8,000 + 288,000.
    assert.equal(await page.locator("#at-price").textContent(), "RM 296,000");
    await page.click("#preset-0");
    assert.equal(await page.inputValue("#amount"), "38,000");
    assert.ok(await page.locator("#amount-hint").isHidden());
  });
  if (shots) await page.screenshot({ path: path.join(shots, "quote.png"), fullPage: true });

  await step("no analytics or chat loads on the quote", async () => {
    assert.ok(!requests.some((r) => /googletagmanager|google-analytics/.test(r)), "GA was requested");
    assert.equal(await page.locator('script[src*="googletagmanager"]').count(), 0);
  });

  await step("a used code does not work again", async () => {
    const other = await browser.newContext();
    const p = await other.newPage();
    await p.goto(url);
    assert.equal(await p.locator("#at-price").count(), 0, "a fresh browser is past the gate");
    await p.fill('input[name="email"]', email);
    await p.click('button[type="submit"]');
    await p.waitForSelector('input[name="code"]');
    await p.fill('input[name="code"]', code);
    await p.check('input[name="consent"]');
    await p.click(".gate-button");
    await p.waitForSelector(".gate-error");
    assert.match(await p.locator(".gate-error").textContent(), /not valid or has expired/);
    await other.close();
  });

  await step("the session survives a reload and is HttpOnly", async () => {
    await page.reload();
    await page.waitForSelector("#at-price");
    const cookies = await context.cookies();
    const session = cookies.find((c) => c.name.includes("session_token"));
    assert.ok(session?.httpOnly, "session cookie is not HttpOnly");
    assert.equal(session.sameSite, "Lax");
    assert.ok(session.expires - Date.now() / 1000 <= 24 * 3600 + 60, "session outlives 24 hours");
  });

  console.log(`\n${done.length} checks passed.`);
} finally {
  await browser.close();
}
