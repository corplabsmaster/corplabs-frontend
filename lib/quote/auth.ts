import { AsyncLocalStorage } from "node:async_hooks";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { emailOTP } from "better-auth/plugins";
import type { QuoteDb } from "./db/client";
import { authSchema } from "./db/schema";

export const CODE_LENGTH = 6;
export const CODE_TTL_SECONDS = 10 * 60;
export const CODE_ATTEMPTS = 5;
export const SESSION_SECONDS = 24 * 60 * 60;

/**
 * Better Auth hands a new code to its `sendVerificationOTP` hook, which knows
 * the email but not which quote asked. The caller opens a sink around the
 * request and takes the code from it, so the quote-aware code in service.ts
 * decides whether and how the email goes out.
 */
const codeSink = new AsyncLocalStorage<{ code?: string }>();

export interface AuthConfig {
  db: QuoteDb;
  secret: string;
  baseURL: string;
  secureCookies: boolean;
  /** Set cookies through next/headers. Off in tests, which read the headers. */
  next: boolean;
}

/**
 * Sessions and one-time codes.
 *
 * Better Auth's HTTP handler is deliberately NOT mounted (there is no
 * /api/auth route): every call goes through `auth.api` from our own server
 * actions, which add the viewer-list check, the consent tick, the rate limits
 * and the log. A public endpoint would let a caller skip all four.
 */
export function createAuth(config: AuthConfig) {
  return betterAuth({
    secret: config.secret,
    baseURL: config.baseURL,
    database: drizzleAdapter(config.db, { provider: "pg", schema: authSchema }),
    session: {
      expiresIn: SESSION_SECONDS,
      // A hard lifetime: activity does not extend a session.
      disableSessionRefresh: true,
    },
    advanced: { cookiePrefix: "cl-quote", useSecureCookies: config.secureCookies },
    plugins: [
      emailOTP({
        otpLength: CODE_LENGTH,
        expiresIn: CODE_TTL_SECONDS,
        allowedAttempts: CODE_ATTEMPTS,
        storeOTP: "hashed",
        async sendVerificationOTP({ otp }) {
          const sink = codeSink.getStore();
          if (!sink) throw new Error("A code was issued outside issueCode().");
          sink.code = otp;
        },
      }),
      ...(config.next ? [nextCookies()] : []),
    ],
  });
}

export type QuoteAuth = ReturnType<typeof createAuth>;

/** Creates and stores a fresh sign-in code for the email, replacing any earlier one. */
export async function issueCode(auth: QuoteAuth, email: string): Promise<string> {
  const sink: { code?: string } = {};
  await codeSink.run(sink, () =>
    auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } })
  );
  if (!sink.code) throw new Error("Better Auth did not issue a code.");
  return sink.code;
}
