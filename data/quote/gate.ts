/**
 * Copy for the screens outside the quote itself: sign-in and expiry. Shown
 * before anyone is identified, so nothing here may name a client or a project.
 * If the consent statement changes, bump CONSENT_VERSION in lib/quote/service.ts.
 */
export interface GateCopy {
  metaTitle: string;
  brand: string;
  pill: string;
  title: string;
  lead: string;
  email: { label: string; placeholder: string; submit: string; pending: string };
  sent: string;
  code: { label: string; submit: string; pending: string; change: string; resend: string };
  /** The statement to tick before the code is accepted. Null where none applies. */
  consent: string | null;
  errors: { email: string; consent: string; code: string; limited: string; unavailable: string };
  help: string;
}

export const quoteGate = {
  metaTitle: "Private estimate",
  brand: "Corplabs",
  pill: "Private · Sign-in required",
  title: "This estimate is private",
  lead: "It was prepared for a named client. Enter your work email and we will send a one-time code to sign you in.",
  email: {
    label: "Work email",
    placeholder: "you@company.com",
    submit: "Send me a code",
    pending: "Sending…",
  },
  /** Identical for every address, listed or not. */
  sent: "If {email} is on the list for this estimate, a 6-digit code is on its way. It works once and expires in 10 minutes.",
  code: {
    label: "6-digit code",
    submit: "Open the estimate",
    pending: "Checking…",
    change: "Use a different email",
    resend: "Send a new code",
  },
  consent:
    "I understand that this estimate is confidential. It is issued to my organisation for its own evaluation, and I will not copy it or share it outside my organisation without written consent from Corplabs.",
  errors: {
    email: "Enter a valid email address.",
    consent: "Tick the confidentiality statement to continue.",
    code: "That code is not valid or has expired. Check it, or send a new one.",
    limited: "Too many attempts. Wait 15 minutes and try again.",
    unavailable: "This page is not available right now. Please try again later.",
  },
  help: "No code? Check the address and your spam folder, or ask your Corplabs contact to add you.",
  expired: {
    pill: "Access ended",
    title: "Your access to this estimate has ended",
    lead: "Estimates are open for a limited time. If you need to see it again, ask and we will reopen it for you.",
    signedInAs: "Signed in as {email}.",
    request: {
      label: "Request more time",
      pending: "Sending…",
      sent: "Your request has reached us. We will email you when the estimate is open again.",
      already: "You have already asked. We will email you when the estimate is open again.",
      limited: "Too many attempts. Wait 15 minutes and try again.",
      failed: "We could not send your request. Please email your Corplabs contact instead.",
      gate: "This page has changed. Reload it and try again.",
    },
  },
  /** The closing section of an open estimate. */
  discovery: {
    title: "Ready to Start?",
    lead: "Tell us and we will send the discovery agreement and arrange the first session. Pressing the button commits you to nothing.",
    request: {
      label: "Start discovery",
      pending: "Sending…",
      sent: "Thank you. Your Corplabs contact has been told and will write to you with the next step.",
      already: "You have already told us. Your Corplabs contact will write to you with the next step.",
      limited: "Too many attempts. Wait 15 minutes and try again.",
      failed: "We could not send your request. Please email your Corplabs contact instead.",
      gate: "This page has changed. Reload it and try again.",
    },
  },
};

/** Wording for one viewer button: its label and what it says afterwards. */
export type RequestCopy = typeof quoteGate.discovery.request;

/** Sign-in for the staff pages. Same form, no confidentiality tick. */
export const staffGate: GateCopy = {
  metaTitle: "Staff sign-in",
  brand: "Corplabs",
  pill: "Staff · Sign-in required",
  title: "Staff sign-in",
  lead: "Enter your Corplabs email and we will send a one-time code.",
  email: { label: "Email", placeholder: "you@corplabs.co", submit: "Send me a code", pending: "Sending…" },
  sent: "If {email} is a staff address, a 6-digit code is on its way. It works once and expires in 10 minutes.",
  code: quoteGate.code,
  consent: null,
  errors: quoteGate.errors,
  help: "Staff access is limited to the addresses in STAFF_EMAILS.",
};
