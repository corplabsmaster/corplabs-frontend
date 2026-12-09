# Plan: gated client quote calculator (v1)

Spec: `docs/reference/fee-calculator.html`. Plan only. `/corpcode` is untouched.

## 1. Stack findings

| Need | Today | Proposal |
| --- | --- | --- |
| Framework, hosting | Next.js 16 App Router, TS strict, Tailwind v4, Vitest. Vercel, with a preview per PR. | No change. |
| Server code | Route handlers exist (`/api/contact`). | Server components and server actions. |
| Database | None. | Neon Postgres via the Vercel integration (a DB branch per preview), with Drizzle. |
| Auth | None for visitors. | Better Auth with its email-OTP plugin, for viewers and staff. |
| Email sender | None. | Resend over `fetch`. Needs SPF/DKIM records on corplabs.co. |
| Rate limiting | In-memory map, resets per instance. | Counters in Postgres. |

Repo points the build must handle:
- The root layout loads GA4 and the chat widget on every route. GA would send the secret quote URL to Google, so `/q` and `/staff` load neither.
- The site has a light theme; the reference is dark only. Quote routes force dark.
- Repo rules: copy in `data/`, logic in `lib/` with tests.

## 2. Data model and routes

- Better Auth tables: `user`, `session`, `verification`, rate-limit.
- `quote`: `id`, `public_id` (e.g. `CPL-2612-0007`), `token` (32 random bytes, unique), `client_name`, `project`, `discovery_weeks`, `presets`, `cap_note`, `timeline_note`, `copy_overrides`, `rules_version`, `rules_snapshot`, `access_days` (3), `access_started_at`, `expires_at`, `created_by`, `created_at`.
- `quote_viewer`: `quote_id`, `email`, `added_by`, `added_at`, `removed_at`.
- `quote_event` (append-only): `quote_id`, `type`, `email`, `ip`, `user_agent`, `meta`, `created_at`.

| Route | Purpose |
| --- | --- |
| `/q/[token]` | Gate, calculator or expired screen. Dynamic, `no-store`, noindex. |
| `/staff/quotes`, `/new`, `/[id]` | List; create; viewers, log, reopen, copy link. |
| ~~`/api/auth/[...all]`~~ | Not built; see section 8. |

Viewer actions are server actions: request code, verify code with consent, request more time, start discovery. `robots.ts` disallows `/q/` and `/staff/`; the sitemap lists fixed paths, so nothing to remove.

## 3. Splitting the reference file

- **`lib/quote/rules/v1.ts`**: all of `TERMS`, plus `weeklyRate`, `minFee` and `maxWeeks`, which sit in `CONFIG.discovery` today but are the same for every client. New rules go in `v2.ts`; `v1` is never edited.
- **`lib/quote/calc.ts`**: `roundRM`, `discoveryFor`, `supportFor`, `buildWeeksFor`, `calc`, `stagedFee`, as pure functions that take the rules as an argument. A quote computes only from its own snapshot.
- **Per quote, from the form**: client, project, discovery weeks, presets, cap note, timeline note, viewers, access days.
- **Per quote, derived**: date, opening build (first preset), `presetNote`, document ID (`public_id`), watermark (viewer email and `public_id`).
- **Components** (`components/quote/`): `QuoteGate`, `ExpiredScreen`, `QuoteCalculator` (the one client component with build and weeks state: inputs, Three Ways to Pay, Budget by Year, Inside the Monthly Plan), `TrainingTable`, `QuoteFaq`, `TermsList` (server-rendered), `CopyProtection`, `StartDiscoveryButton`.
- **Shared copy** (`data/quote/v1.ts`): hero, option cards, plan tables, terms, footer and the FAQ, except the items below. It is versioned with the rules, or a later copy edit would change a sent quote.
- **Copy that looks shared but is client-specific** (moves to `copy_overrides`; see question 1):
  - Training table: "hands-on with your own projects", "Session for consultants or clients", "Loading your existing projects".
  - FAQ "What does the monthly fee include?": the allowance list (staff users, outside users, live projects, AI-read letters) and the matching Terms bullet.
  - FAQ "How long until we can use the system?" and "Can the price go up?" already carry the timeline and cap notes.
- **Hard-coded figures**: the reference repeats rule values in prose (36 months, 30%, 15%, RM 1,500, RM 1,440). The port derives them from the snapshot.

## 4. Security notes

- **Gate**: one server function, `getAuthorisedQuote(token, session)`, called by the page and every action. On each request it checks that the session email is a current viewer and the quote is open. Middleware is not the gate.
- **Before sign-in** the response is a generic gate with no client name, project or figure in the HTML, title or RSC payload. An unknown token renders the same gate. The snapshot is passed as props only after the check, so the public JS bundle holds formulas without numbers.
- **Codes**: a request always returns the same message. An email goes out only if the address is on that quote's viewer list, and after the response, so timing matches. 6 digits, 10 minutes, single use, 5 attempts, stored hashed. Limits: 3 requests per email and 10 per IP per 15 minutes.
- **Consent**: verify rejects a request without the tick, and logs statement version, email, IP and time.
- **Sessions**: httpOnly, secure, SameSite=Lax; 24 hours, never past the quote's expiry. Staff 12 hours.
- **Logged**: code requested (listed or not), code sent, failed attempt, consent, sign-in, each view, expired view, both button requests, viewer added or removed, reopened.
- **Headers** on `/q/*`: `no-store`, `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`.
- Copy protection deters and attributes. It cannot stop a screenshot; the watermark identifies the source.

## 5. Phases

1. **One seeded quote end to end on a preview**: database, auth, email, rules and calc with tests, gate, consent, calculator with watermark, events. *Gate: you sign in on the preview with a listed email, figures match the five rows, and view-source before sign-in shows nothing.*
2. **Staff**: sign-in, create form, viewer add and remove, log view. *Gate: you create a quote and open it as a viewer unaided.*
3. **Lifecycle**: access window, expired screen, Request more time, reopen, Start discovery, notifications. *Gate: a quote forced to expire shows the screen, and both buttons reach your inbox.*
4. **Hardening and launch**: rate limits, headers, GA exclusion, screenshot comparison with the reference, production DNS. *Gate: test list green; one real quote sent.*

## 6. Tests

Unit (Vitest):
- The five reference rows, all six outputs, pinned to rules v1.
- `buildWeeksFor` at and between pace points; `stagedFee` against the FAQ example; buy-out at 0, 12, 24, 36 months.
- A v1 quote returns the same figures after a v2 exists.

End to end (Playwright on a preview, email captured):
- Page source and RSC payload before sign-in hold no quote data; an unknown token gives the same gate.
- An unlisted email gets the same response and no code; a listed email gets one.
- A used code fails; an expired code fails; the sixth wrong attempt locks the code.
- Verify without the consent tick fails.
- A viewer of quote A cannot open quote B; a removed viewer loses access.
- An expired quote shows the expired screen with no figures; reopening restores it.
- Code sent, sign-in and view each write one event.
- The watermark shows the viewer's email and the quote ID.
- `/q/*` is noindex, absent from the sitemap, and loads no GA.
- Requests beyond the per-email and per-IP limits are refused.

## 7. Decided (9 Dec 2026)

- The access window starts at the first sign-in by any viewer.
- The expired screen is shown only after sign-in.
- Staff sign in by email code, limited to a `STAFF_EMAILS` allowlist.
- Codes are sent from `quotes@corplabs.co`. Someone must still add the DNS records.

- Client-specific training and allowance copy: neutral defaults, with a per-quote override (`copy_overrides`). The form field for it comes with the staff form in phase 2.
- Reopening restarts the window with the same number of days, editable at reopen.
- Unlisted emails stay in the log. The privacy page says so.
- Staff notifications go to one shared inbox, set by an env var, plus the log.

## 8. Changes made while building phase 1

- **No `/api/auth` route.** Better Auth is called only from our own server actions. A public auth endpoint would let a caller skip the viewer-list check, the consent tick, the rate limits and the log.
- **Consent is logged when the code verifies**, not before. An acceptance tied to a successful sign-in is the record worth keeping; an attempt without the tick is refused before the code is looked at.
- **The build applies migrations** (`npm run db:migrate`), and does nothing where `DATABASE_URL` is unset.
- **Middleware skips `/q` and `/staff`**, so they get no currency cookie.

## 9. Changes made while building phase 2

- **Staff are an env allowlist** (`STAFF_EMAILS`), signed in with the same one-time code, session 12 hours. No roles table until there is a second role.
- **Removing a viewer keeps the row** (`removed_at`) so the log stays readable. Adding them back resets their confidentiality acceptance.
- **Per-client wording** (training rows, monthly inclusions, terms allowances) is an optional "Advanced" part of the form; blank means the standard copy.
- **Limits:** 20 viewers a quote, 1 to 4 build presets, access window 1 to 30 days.

## 10. Changes made while building phase 3

- **Notifications go to `QUOTE_NOTIFY_EMAILS`**, or to every staff address when it is unset, so the shared inbox can be added later without a code change.
- **"End access now"** was added for staff. It is how a quote is forced to expire for the gate, and it is useful when a link was sent to the wrong person.
- **Reopening emails the viewers who asked.** The email names no client and has no link.
- **Each button works once per viewer**: once per closed window for more time, once per quote for Start discovery. A press whose email failed is logged as such and can be retried.
- **Start discovery** is a closing section on the open quote; the reference file has no such section. Its wording is in `data/quote/gate.ts`.

## 11. Launch checklist (phase 4)

Code side, done: the test list in section 6 is covered by `npm test` and the two browser scripts; `/q` and `/staff` are served `no-store`, `noindex`, `no-referrer` and cannot be framed; the port matches the reference in size and type at 1280 and 390 pixels wide.

An independent security review found no way to see a quote before the gate, cross from one quote to another, or reach a staff action without a staff session. Its five findings were fixed:

- The per-address limit is checked first. The per-email limits count only listed addresses, and the one on code requests is silent, so a stranger cannot lock someone out or learn who is listed.
- Code checks are also capped at 30 per email per day.
- The link in staff emails is built from configuration, never from request headers.
- The client address comes from Vercel's own header; with none, the per-address limit is skipped instead of shared.
- A refused code for an unlisted email takes as long as one for a listed email.

Known and accepted: someone who has a quote's address and a viewer's email can use up that viewer's code checks for a day. Staff can be locked out the same way by anyone who knows a staff address; that is the price of the daily cap on guessing.

Owner side, before the first real quote:

1. Vercel **Production** env: `DATABASE_URL` (pooled), `BETTER_AUTH_SECRET` (32+ random characters, different from preview), `RESEND_API_KEY`, `STAFF_EMAILS`, and `QUOTE_NOTIFY_EMAILS` if there is a shared inbox. Leave `QUOTE_SEED_EMAILS` off production.
2. Resend: verify `corplabs.co` (SPF and DKIM records), then send a test code to an outside mailbox and check it does not land in spam.
3. On the preview, walk the three gates: sign in as a viewer; create a quote as staff; end access, request more time, reopen, start discovery.
4. Merge. The production build applies the migration.
5. On production: sign in at `/staff`, create the real quote, open its link in a private window with a listed email, then send the link.

## 12. Still open


- The address of the shared inbox for staff notifications: set it as `QUOTE_NOTIFY_EMAILS`. Until then every staff address is notified.
- DNS records for `quotes@corplabs.co` on Resend.
