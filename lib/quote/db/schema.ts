import {
  boolean,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { QuoteRules } from "../rules/types";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/* ── Better Auth ────────────────────────────────────────────────────────────
 * Column names follow Better Auth's defaults; only the SQL table names carry
 * an auth_ prefix (`user` is a reserved word in Postgres). */

export const user = pgTable("auth_user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "auth_session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("auth_session_user_idx").on(t.userId)]
);

export const account = pgTable(
  "auth_account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("auth_account_user_idx").on(t.userId)]
);

export const verification = pgTable(
  "auth_verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("auth_verification_identifier_idx").on(t.identifier)]
);

/* ── Quotes ───────────────────────────────────────────────────────────────── */

export interface QuotePreset {
  label: string;
  build: number;
}

export interface TrainingRow {
  title: string;
  detail: string;
  /** A fixed word, or a multiple of the hourly rate. */
  price: "included" | "quoted" | { hours: number };
}

/** Per-quote wording that replaces the shared defaults in data/quote/. */
export interface QuoteCopyOverrides {
  trainingRows?: TrainingRow[];
  /** The whole answer to "What does the monthly fee include?". */
  monthlyIncludes?: string;
  /** The allowances line under "Terms Behind These Figures". */
  termsAllowances?: string;
}

/** Feeds the human-readable quote ID, e.g. CPL-2612-0007. */
export const quotePublicSeq = pgSequence("quote_public_seq", { startWith: 1 });

export const quote = pgTable("quote", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Shown in the watermark and the footer. Not a secret. */
  publicId: text("public_id").notNull().unique(),
  /** The unguessable part of the URL. */
  token: text("token").notNull().unique(),
  clientName: text("client_name").notNull(),
  project: text("project").notNull(),
  discoveryWeeks: integer("discovery_weeks").notNull(),
  presets: jsonb("presets").$type<QuotePreset[]>().notNull(),
  capNote: text("cap_note").notNull(),
  timelineNote: text("timeline_note").notNull(),
  copyOverrides: jsonb("copy_overrides").$type<QuoteCopyOverrides>().notNull().default({}),
  rulesVersion: integer("rules_version").notNull(),
  rulesSnapshot: jsonb("rules_snapshot").$type<QuoteRules>().notNull(),
  accessDays: integer("access_days").notNull().default(3),
  /** Set at the first sign-in by any viewer; the window runs from here. */
  accessStartedAt: ts("access_started_at"),
  expiresAt: ts("expires_at"),
  createdBy: text("created_by").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const quoteViewer = pgTable(
  "quote_viewer",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => quote.id, { onDelete: "cascade" }),
    /** Lower-cased. */
    email: text("email").notNull(),
    addedBy: text("added_by").notNull(),
    addedAt: ts("added_at").notNull().defaultNow(),
    removedAt: ts("removed_at"),
    /** Latest acceptance of the confidentiality statement, and which wording. */
    consentedAt: ts("consented_at"),
    consentVersion: text("consent_version"),
  },
  (t) => [uniqueIndex("quote_viewer_quote_email_idx").on(t.quoteId, t.email)]
);

export const QUOTE_EVENT_TYPES = [
  "code_requested",
  "code_sent",
  "code_send_failed",
  "code_failed",
  "consent_accepted",
  "signed_in",
  "viewed",
  "expired_viewed",
  "extension_requested",
  "discovery_requested",
  "viewer_added",
  "viewer_removed",
  "reopened",
  "closed",
  "created",
] as const;
export type QuoteEventType = (typeof QUOTE_EVENT_TYPES)[number];

/** Append-only. Nothing in the app updates or deletes a row. */
export const quoteEvent = pgTable(
  "quote_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Null when the token in the request matched no quote. */
    quoteId: uuid("quote_id").references(() => quote.id, { onDelete: "cascade" }),
    type: text("type").$type<QuoteEventType>().notNull(),
    email: text("email"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("quote_event_quote_idx").on(t.quoteId, t.createdAt)]
);

/** Fixed-window counters for code requests and attempts. */
export const quoteRateLimit = pgTable("quote_rate_limit", {
  key: text("key").primaryKey(),
  windowStart: ts("window_start").notNull().defaultNow(),
  count: integer("count").notNull().default(0),
});

export const authSchema = { user, session, account, verification };
