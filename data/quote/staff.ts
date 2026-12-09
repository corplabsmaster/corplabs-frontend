import type { QuoteEventType } from "@/lib/quote/db/schema";
import type { QuoteFormField, QuoteStatus, ViewerChange } from "@/lib/quote/staff";

/** Copy for the staff pages under /staff. Staff-only, so it can name clients. */
export const staffCopy = {
  metaTitle: "Quotes",
  brand: "Corplabs",
  pill: "Staff",
  signedInAs: "Signed in as {email}",
  signOut: "Sign out",
  nav: { quotes: "Quotes", create: "New quote" },

  list: {
    title: "Quotes",
    lead: "Each quote is a private calculator for one client. Open one to manage who can see it and to read its log.",
    empty: "No quotes yet. Create the first one.",
    cols: ["ID", "Client", "Project", "Viewers", "Created", "Access"],
  },
  status: {
    unopened: "Not opened yet",
    open: "Open until {date}",
    expired: "Expired {date}",
  } satisfies Record<QuoteStatus, string>,

  form: {
    title: "New quote",
    lead: "The pricing rules in force today are saved with the quote. It will not change if the rules change later.",
    sections: { client: "Client", figures: "Figures", notes: "Notes shown to the client", advanced: "Advanced: wording for this client" },
    fields: {
      clientName: { label: "Client name", help: "As it should appear on the page, for example Acme Sdn Bhd." },
      project: { label: "Project", help: "Shown in the page heading." },
      viewerEmails: {
        label: "Viewer emails",
        help: "One per line or separated by commas. Only these addresses can be sent a sign-in code. You can change the list later.",
      },
      discoveryWeeks: { label: "Discovery, in weeks", help: "The length quoted to this client, 1 to {maxWeeks}." },
      presets: {
        label: "Build estimates",
        help: "One to four buttons the client can press. Each build must be between {minBuild} and {maxBuild}. The first one is shown when the page opens.",
        name: "Label",
        amount: "Build, RM",
      },
      accessDays: {
        label: "Access window, in days",
        help: "Counted from the first sign-in by any viewer. 1 to 30.",
      },
      capNote: {
        label: "Cap note",
        help: "Completes the answer to “Can the price go up after we agree it?”. For example: For the scope in our estimate, the pilot stays at RM 50,000 and the full system will not exceed RM 210,000, discovery included.",
      },
      timelineNote: { label: "Timeline note", help: "The whole answer to “How long until we can use the system?”." },
      trainingRows: {
        label: "Optional training rows",
        help: "Leave empty for the standard rows. Otherwise one row per line: Title | Detail | Price. The price is a number of hours, or the word quoted or included.",
      },
      monthlyIncludes: {
        label: "What the monthly fee includes",
        help: "Leave empty for the standard answer, which lists no numbers. Otherwise the whole answer, with this client's allowances.",
      },
      termsAllowances: {
        label: "Allowances line in the terms",
        help: "Leave empty for the standard line.",
      },
    } satisfies Record<QuoteFormField, { label: string; help: string; name?: string; amount?: string }>,
    errors: {
      required: "This is needed.",
      long: "This is too long.",
      email: "One of these is not a valid email address.",
      many: "A quote can have at most 20 viewers.",
      range: "This is outside the allowed range.",
      label: "Each build estimate needs a short label and an amount.",
      format: "Each row needs three parts separated by |, and the price must be hours, quoted or included.",
    } as Record<string, string>,
    summary: "Some fields need attention. Nothing was saved.",
    failed: "The quote could not be saved. Try again.",
    submit: "Create quote",
    pending: "Creating…",
  },

  detail: {
    back: "All quotes",
    created: "Created {date} by {by} · rules version {version}",
    link: {
      title: "Private link",
      lead: "Send this address to the viewers. It shows nothing until they sign in with an email on the list below.",
      copy: "Copy link",
      copied: "Copied",
      open: "Open",
    },
    summary: {
      title: "What the client sees",
      discovery: "Discovery",
      presets: "Build estimates",
      access: "Access",
      accessDays: "{days} days from first sign-in",
      capNote: "Cap note",
      timelineNote: "Timeline note",
      custom: "Custom wording",
      customNone: "Standard",
      customSome: "Set for: {fields}",
    },
    viewers: {
      title: "Viewers",
      lead: "Removing a viewer takes effect at once, even if they are signed in.",
      cols: ["Email", "Added", "Confidentiality accepted", ""],
      notYet: "Not yet",
      remove: "Remove",
      removed: "Removed {date}",
      add: { label: "Add a viewer", placeholder: "name@company.com", submit: "Add", pending: "Adding…" },
      results: {
        ok: "",
        invalid: "Enter a valid email address.",
        exists: "That email is already on the list.",
        full: "A quote can have at most 20 viewers.",
        missing: "That viewer or quote no longer exists.",
      } satisfies Record<ViewerChange, string>,
    },
    log: {
      title: "Log",
      lead: "Every code request, sign-in and view, newest first.",
      empty: "Nothing yet.",
      cols: ["When", "Event", "Email", "Detail", "IP address"],
      events: {
        created: "Quote created",
        code_requested: "Code requested",
        code_sent: "Code sent",
        code_send_failed: "Code could not be sent",
        code_failed: "Wrong or expired code",
        consent_accepted: "Confidentiality accepted",
        signed_in: "Signed in",
        viewed: "Viewed",
        expired_viewed: "Saw the expired screen",
        extension_requested: "Asked for more time",
        discovery_requested: "Asked to start discovery",
        viewer_added: "Viewer added",
        viewer_removed: "Viewer removed",
        reopened: "Reopened",
      } satisfies Record<QuoteEventType, string>,
      notListed: "Not on the viewer list",
      by: "by {by}",
    },
  },
};
