# Corplabs — corplabs.co

Marketing site for Corplabs and its four product pillars: **Corpi** (AI
WhatsApp sales agents), **Corpcode** (custom software builds), **Corprise**
(subscription-priced Odoo ERP), and **Corpsite** (website packages).

## Stack

- [Next.js](https://nextjs.org) (App Router, static-first) + React + TypeScript
- [Tailwind CSS v4](https://tailwindcss.com) — design tokens live in `app/globals.css`
- [Motion](https://motion.dev) for animation
- [Vitest](https://vitest.dev) for tests

## Getting started

```sh
npm install
npm run dev        # http://localhost:3000
```

Other scripts:

```sh
npm run build      # production build
npm test           # vitest
npm run typecheck  # tsc --noEmit
```

## Project layout

```
app/          # routes (App Router) — one folder per page
components/   # shared React components (layout/, ui/, per-pillar sections)
data/         # ALL user-facing copy, tiers, FAQs — typed TS modules
lib/          # framework-agnostic logic (e.g. corpriseScore) + tests
public/       # static assets
```

Two conventions carried over from the previous site — keep them:

1. **No inline copy in components.** Every user-facing string lives in
   `data/*.ts` so content edits and a future i18n pass never touch markup.
2. **Business logic stays in `lib/` with tests.** UI components consume it.

## History

The site was rebuilt from Gatsby 4 to Next.js in five phases; see
[`docs/REVAMP_PLAN.md`](docs/REVAMP_PLAN.md) for the record. The old Gatsby app
has been removed (it remains in git history and on the pre-revamp `develop`
branch).

## Analytics

Google Analytics 4 loads only when `NEXT_PUBLIC_GA_ID` is set (see
`.env.example`). Leave it unset for local/dev builds — `lib/analytics.ts`
checks the same variable, so no events are sent (and no console warnings
appear) when it is absent.

The tracking plan lives in `lib/analytics.ts`; every event name and parameter
is defined there rather than as strings in components:

| Event | Fires when | Parameters |
| ----- | ---------- | ---------- |
| `contact_submit` | An inquiry reaches Notion | `intent` |
| `contact_error` | An inquiry fails | `reason`, `status` |
| `wizard_complete` | A finder settles on a recommendation | `tool`, `result` |
| `currency_change` | Display currency switched | `display_currency`, `surface` |
| `apply_click` | Apply pressed on a job description | `role`, `placement` |
| `demo_engaged` | Corpi chat demo replayed deliberately | `location` |

Mark `contact_submit` as a key event in GA4 — it is the site's conversion.
Each parameter needs registering as an event-scoped custom dimension before it
can be reported on, and none may use a GA4 reserved name (`currency`, `source`,
`medium`, `campaign`, `value`, the `page_*` set): GA4 rejects those, leaving the
event uncountable.

Two of the finders (problem router, Corpcode and Corprise tier finders) have no
submit step; `lib/use-settled-once.ts` reports them once the answers stop
changing. It watches the *answers*, not the recommendation, so a visitor whose
clicks land back on the default tier is still counted.

## Notion integrations

One internal Notion integration powers both pipelines (create it at
notion.so/profile/integrations, share each database with it, set the env vars):

- **Contact form** → `POST /api/contact` writes to the *Website Inquiries*
  database (`NOTION_API_KEY` + `NOTION_INQUIRIES_DB_ID`). Falls back to a
  polite "email us" message until configured.
- **Careers** → the homepage `#careers` section and `/careers` pull the jobs
  database (`NOTION_JOBS_DB_ID`), rows where `Status = Open`. Post or close a
  role in Notion — no deploy. Falls back to the static list in `data/home.ts`
  until configured.

  Each open role also gets `/careers/<slug>`, rendering the JD from the Notion
  page body with `JobPosting` structured data, so the role is readable on
  corplabs.co and eligible for Google Jobs. Roles added after a deploy render
  on first request. An optional `Apply URL` column drives the apply buttons;
  without one they point at `/contact?intent=careers`. Note that any row set
  to `Open` is published — stale rows are visible roles.

  Edits show up within 30 minutes on their own. To publish one immediately,
  open `/api/revalidate?secret=…` (`REVALIDATE_SECRET`): it clears the
  `notion-jobs` cache tag so the next request rebuilds from Notion. Both the
  board query and the JD bodies carry that tag, so one call covers the
  homepage, `/careers` and every role page.

## Client quotes

After a consultation, a lead is sent a private fee calculator at
`/q/<token>`. The plan and its decisions are in
[`docs/plans/quote-calculator-v1.md`](docs/plans/quote-calculator-v1.md); the
page is a port of [`docs/reference/fee-calculator.html`](docs/reference/fee-calculator.html).

- **Sign-in** is by email plus a one-time code, sent only to emails on that
  quote's viewer list. Nothing about a quote is in the response until
  `getAccess()` in `lib/quote/service.ts` says so; that one function is the
  gate, and it runs on every request.
- **Pricing rules** live in `lib/quote/rules/v1.ts` and the matching copy in
  `data/quote/v1.ts`. Each quote stores a snapshot of its rules and renders
  only from it. Never edit a `v1` file once a quote is out: add `v2`.
- **Storage** is Postgres through Drizzle (`lib/quote/db/schema.ts`). After a
  schema change run `npm run db:generate` and commit the new file in
  `drizzle/`. `npm run build` applies pending migrations first.
- **Staff** create quotes, add or remove viewers and read each quote's log at
  `/staff`. Only emails in `STAFF_EMAILS` can sign in (`getStaff()` in
  `lib/quote/staff.ts`, checked by every page and action).
- **Lifecycle** (`lib/quote/lifecycle.ts`): a quote is open for its access
  window, counted from the first sign-in. After that viewers see a screen with
  no figures and a "Request more time" button; an open quote ends with a
  "Start discovery" button. Both email `QUOTE_NOTIFY_EMAILS` (or all staff).
  Staff reopen a quote, or end access early, from its page.
- **No analytics** load on `/q` or `/staff` (`lib/private-routes.ts`): the
  address is a secret and GA would record it.

Env vars are described in `.env.example`. Locally:

```sh
export DATABASE_URL=postgres://… BETTER_AUTH_SECRET=$(openssl rand -base64 32)
npm run db:migrate
npm run quote:seed -- you@example.com   # prints /q/<token>
npm run dev                             # codes are printed to this console
```

Tests: `npm test` covers the arithmetic against the reference figures. The
sign-in and gate tests need a throwaway Postgres
(`QUOTE_TEST_DATABASE_URL=… npm test`; its public schema is dropped).
`scripts/quote-e2e.mjs` drives a real browser through sign-in and compares
every figure with the reference file; `scripts/quote-staff-e2e.mjs` does the
same for the staff pages.

## Blog (Keystatic)

Posts live in `content/posts/` as Markdoc files — every edit is a commit, and
posts ship as fully static pages. The blog surfaces at `/blog`, with per-post
Article JSON-LD, RSS at `/blog/rss.xml`, and sitemap entries generated
automatically.

The admin is at `/keystatic` and runs in **GitHub mode**: editors sign in with
GitHub and each save commits to this repo, so it works on the deployed site as
well as locally. It needs the four `KEYSTATIC_*` env vars — `.env.example` has
the one-time setup wizard, which must be run locally because GitHub App
creation is deliberately dev-only. Only people with write access to the repo
can publish.

Editing and rendering are independent: the admin talks to the GitHub API, while
pages are built from the checked-out files via `createReader` in `lib/posts.ts`.
So you can also just edit the `.mdoc` files in your editor and push — or swap
`keystatic.config.ts` to `storage: { kind: "local" }` to run the editor against
the filesystem with no credentials.
