# Plan: gated client quote calculator (v1)

Spec: `docs/reference/fee-calculator.html`. Plan only; no code yet. `/corpcode` is untouched.

## 1. Stack findings

| Need | Today | Proposal |
| --- | --- | --- |
| Framework, hosting | Next.js 16 App Router, React 19, TS 6 strict, Tailwind v4, Vitest. Vercel, with a preview per PR. | No change. |
| Server code | Yes: route handlers (`/api/contact`, `/api/revalidate`), Notion via `fetch`. | Server components and server actions. |
| Database | None. | Neon Postgres through the Vercel integration (one DB branch per preview) with Drizzle for schema and migrations. |
| Auth | None for visitors (Keystatic uses GitHub for the blog only). | Better Auth with its email-OTP plugin, for viewers and staff. |
| Email sender | None. | Resend, called with `fetch` like the Notion calls. Needs SPF/DKIM on a corplabs.co sending domain. |
| Rate limiting | In-memory map in `/api/contact`; resets per serverless instance. | Counters in Postgres. No Redis. |

Three things in the repo that the build must handle:
- The root layout loads GA4 and the chat widget on every route. GA would send the secret quote URL to Google, so quote and staff routes must load neither (extend `CHROME_FREE_ROUTES`, gate `<GoogleAnalytics>` by path).
- The site has a light theme; the reference is dark only. Quote routes force dark.
- Repo rules apply: copy in `data/`, logic in `lib/` with tests.

## 2. Data model and routes

- Better Auth tables: `user`, `session`, `verification`, rate-limit.
- `quote`: `id`, `public_id` (e.g. `CPL-2612-0007`, shown in the watermark), `token` (32 random bytes, base64url, unique), `client_name`, `project`, `discovery_weeks`, `presets` jsonb, `cap_note`, `timeline_note`, `copy_overrides` jsonb, `rules_version`, `rules_snapshot` jsonb, `access_days` (3), `access_started_at`, `expires_at`, `created_by`, `created_at`.
- `quote_viewer`: `quote_id`, `email` (lower-cased), `added_by`, `added_at`, `removed_at`.
- `quote_event` (append-only): `quote_id`, `type`, `email`, `ip`, `user_agent`, `meta`, `created_at`.

| Route | Who | Purpose |
| --- | --- | --- |
| `/q/[token]` | viewer | Renders the gate, the calculator, or the expired screen. Dynamic, `no-store`, noindex. |
| `/staff/quotes`, `/new`, `/[id]` | staff | List, create, then viewers, log, reopen and copy link. |
| `/api/auth/[...all]` | — | Better Auth handler. |

Viewer actions are server actions: request code, verify code with consent, request more time, start discovery. `robots.ts` disallows `/q/` and `/staff/`; `sitemap.ts` lists fixed paths, so nothing to remove.

## 3. Splitting the reference file

- **`lib/quote/rules/v1.ts`**: all of `TERMS`, plus `weeklyRate`, `minFee` and `maxWeeks`, which sit in `CONFIG.discovery` today but are the same for every client. New rules mean a new `v2.ts`; `v1` is never edited.
- **`lib/quote/calc.ts`**: `roundRM`, `discoveryFor`, `supportFor`, `buildWeeksFor`, `calc`, `stagedFee` as pure functions that take the rules as an argument. A quote always computes from its own snapshot.
- **Per quote, from the staff form**: client, project, discovery weeks, presets, cap note, timeline note, viewers, access days.
- **Per quote, derived**: date (creation month), opening build (first preset), `presetNote` (generated from presets and the discovery fee), document ID (`public_id`), watermark (viewer email and `public_id`).
- **Components** (`components/quote/`): `QuoteGate`, `ExpiredScreen`, `QuoteCalculator` (the one client component holding build and weeks state: inputs, Three Ways to Pay, Budget by Year, Inside the Monthly Plan), `TrainingTable`, `QuoteFaq`, `TermsList` (server-rendered), `CopyProtection` (watermark, copy/print blocking, toast, console notice), `StartDiscoveryButton`.
- **Shared copy** (`data/quote/v1.ts`): hero, option cards, plan tables, terms, footer and every FAQ answer except the parts below. It is versioned with the rules, because a later copy edit would otherwise change a sent quote.
- **Copy that reads as shared but is client-specific**:
  - Training table: "hands-on with your own projects", "Session for consultants or clients", "Loading your existing projects".
  - FAQ "What does the monthly fee include?": the allowance list (15 staff users, 40 outside users, 8 live projects, 50 AI-read letters…) and the matching Terms bullet.
  - FAQ "How long until we can use the system?" and "Can the price go up?" are already the timeline and cap notes.
  
  These move to `copy_overrides` with neutral defaults (see question 3).
- **Hard-coded figures**: the reference repeats rule values in prose (36 months, 30%, 15%, RM 1,500, "8 hours at RM 180, which is RM 1,440"). The port derives them from the snapshot so copy and figures cannot disagree.
- Dropped: the `window.claude.hot` hooks and the Google Fonts link (`next/font` already loads both fonts).

## 4. Security notes

- **Gate**: enforced in one server function, `getAuthorisedQuote(token, session)`, called by the page and by every action. It checks, on each request, that the session email is a current viewer and the quote is open. Middleware is not the gate. Removing a viewer or expiry takes effect on the next request.
- **Before sign-in** the response is a generic gate: no client name, project or figures in the HTML, the title, metadata or the RSC payload. An unknown token renders the same gate. Quote data and the rules snapshot are passed as props only after the check; the public JS bundle holds formulas without numbers.
- **Codes**: requesting a code always returns the same message. The send hook emails only if the address is on that quote's viewer list, and sends after the response so timing matches. 6 digits, 10 minutes, single use, 5 attempts, stored hashed. Limits: 3 requests per email and 10 per IP per 15 minutes.
- **Consent**: the verify action rejects a request without the tick, and logs the statement version, email, IP and time before it checks the code.
- **Sessions**: httpOnly, secure, SameSite=Lax cookie; 24 hours, never past the quote's expiry. Staff sessions 12 hours, limited to an allowlist.
- **Logged**: code requested (listed or not), code sent, failed attempt, consent, sign-in, each view, expired view, more-time and discovery requests, viewer added or removed, reopened. The log is not written to GA.
- **Headers** on `/q/*`: `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`.
- Copy protection deters and attributes; it cannot stop a screenshot. The watermark is what identifies the source.

## 5. Phases

1. **One seeded quote end to end on a preview.** Neon, Drizzle, Better Auth, Resend, rules module and calc with tests, gate, consent, ported calculator with watermark, events written. Quote seeded by script. *Gate: you sign in on the preview with a listed email, figures match the five rows, and view-source before sign-in shows nothing.*
2. **Staff.** Staff sign-in, create form, viewer add and remove, log view. *Gate: you create a quote and open it as a viewer without help from engineering.*
3. **Lifecycle.** Access window, expired screen, Request more time, reopen, Start discovery, staff notifications. *Gate: a quote forced to expire shows the screen, and both buttons reach your inbox.*
4. **Hardening and launch.** Rate-limit tests, headers, GA and chat exclusion, screenshot comparison against the reference, production env and DNS. *Gate: full test list green; one real quote sent.*

## 6. Tests

Unit (Vitest):
- The five reference rows, pinned to rules v1, for all six outputs.
- `buildWeeksFor` at each pace point and between; `stagedFee` against the FAQ example; buy-out at 0, 12, 24 and 36 months.
- A quote created under v1 returns the same figures after a v2 exists.

End to end (Playwright against a preview, email in capture mode):
- Page source and RSC payload before sign-in hold no client name, project or figure.
- An unknown token and a real token give the same gate.
- An unlisted email gets the same response and no email; a listed email gets one.
- A used code fails; an 11-minute-old code fails; the sixth wrong attempt locks the code.
- Verify without the consent tick fails and logs nothing as accepted.
- A viewer of quote A cannot open quote B; a removed viewer loses access on the next request.
- An expired quote shows the expired screen with no figures; reopening restores it.
- Each of code sent, sign-in and view writes one event.
- The watermark shows the viewer's email and the quote ID.
- `/q/*` responds noindex and no-store, is absent from the sitemap, and loads no GA script.
- Requests beyond the per-email and per-IP limits are refused.

## 7. Open questions

1. **When does the access window start?** Recommend at the first sign-in by any viewer, so a lead who opens the email on day 4 is not already locked out.
2. **Is the expired screen shown before sign-in?** Recommend no: sign-in first, then the expired screen. Expiry is quote information, and the request then carries a known email.
3. **Client-specific training and allowance copy.** Recommend neutral defaults plus an optional "Advanced" section in the staff form to override them per quote.
4. **Who is staff?** Recommend email code sign-in limited to a `STAFF_EMAILS` allowlist. Simpler than a second provider.
5. **Where do notifications go?** Recommend one shared inbox by email, plus the event log. Which address?
6. **Sending address and DNS.** Recommend `quotes@corplabs.co` on Resend. Someone needs to add the DNS records.
7. **Does reopening restart the full window?** Recommend yes, with the same number of days, editable at reopen.
8. **Unlisted emails in the log.** Recommend keeping them: it shows when a link was forwarded. Add a line to the privacy page.
9. **Better Auth fit.** Its OTP plugin covers length, expiry and attempts. If the uniform-response or quote-scoped checks fight the plugin in phase 1, fall back to a small OTP table of our own and keep Better Auth for sessions.
