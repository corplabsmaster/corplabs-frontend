import { appendFile } from "node:fs/promises";

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export type SendMail = (mail: Mail) => Promise<void>;

const DEFAULT_FROM = "Corplabs <quotes@corplabs.co>";

/** Resend over its REST API — one call, so no SDK (same as the Notion calls). */
export function resendMailer(apiKey: string, from: string = DEFAULT_FROM): SendMail {
  return async ({ to, subject, text }) => {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Resend rejected the email (${res.status}): ${detail.slice(0, 300)}`);
    }
  };
}

/**
 * The mailer for this environment.
 *
 * - QUOTE_EMAIL_CAPTURE_FILE: append each email to that file as a JSON line.
 *   For end-to-end tests; ignored on Vercel so it can never divert real mail.
 * - RESEND_API_KEY: send through Resend.
 * - Neither, outside production: print to the server console.
 * - Neither, in production: fail, so a missing key is noticed instead of
 *   codes silently going nowhere.
 */
export function defaultMailer(env: NodeJS.ProcessEnv = process.env): SendMail {
  const captureFile = env.QUOTE_EMAIL_CAPTURE_FILE;
  if (captureFile && !env.VERCEL) {
    return async (mail) => {
      await appendFile(captureFile, JSON.stringify({ ...mail, at: new Date().toISOString() }) + "\n");
    };
  }
  if (env.RESEND_API_KEY) {
    return resendMailer(env.RESEND_API_KEY, env.QUOTE_EMAIL_FROM || DEFAULT_FROM);
  }
  if (env.NODE_ENV !== "production") {
    return async (mail) => {
      console.info(`[quote mail] to ${mail.to}: ${mail.subject}\n${mail.text}`);
    };
  }
  return async () => {
    throw new Error("RESEND_API_KEY is not set; cannot send quote emails.");
  };
}
