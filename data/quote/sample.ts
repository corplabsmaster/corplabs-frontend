import type { NewQuote } from "@/lib/quote/service";

/**
 * The quote in docs/reference/fee-calculator.html, word for word, including
 * the training rows and allowances that were written for that client. Used to
 * seed a preview or local database and by the end-to-end comparison with the
 * reference file. Not a real client.
 */
export const SAMPLE_QUOTE: Omit<NewQuote, "viewerEmails" | "createdBy"> = {
  clientName: "Sample Client Sdn Bhd",
  project: "Sample Project",
  discoveryWeeks: 3,
  presets: [
    { label: "Pilot", build: 38000 },
    { label: "Full system, low", build: 128000 },
    { label: "Full system, high", build: 198000 },
  ],
  capNote:
    "For the scope in our estimate, the pilot stays at RM 50,000 and the full system will not exceed RM 210,000, discovery included.",
  timelineNote:
    "The pilot takes about 8 weeks: 3 weeks of discovery and 5 weeks of build. Under options 1 and 2 the full system can be ready in about 5 to 6 months, if the remaining modules are built while you trial the pilot. Under the monthly plan they start after three months of use, so allow 8 to 9 months. These timings cover building and testing. Rolling the system out to your whole team comes after.",
  copyOverrides: {
    trainingRows: [
      { title: "Extra session, online", detail: "Up to 2 hours for any team or topic", price: { hours: 2 } },
      { title: "Half day at your office", detail: "4 hours, hands-on with your own projects", price: { hours: 4 } },
      { title: "Full day at your office", detail: "8 hours, hands-on with your own projects", price: { hours: 8 } },
      {
        title: "Session for consultants or clients",
        detail: "One hour online for outside users, with a one-page guide",
        price: { hours: 1 },
      },
      {
        title: "Loading your existing projects",
        detail: "We set up your current projects and records in the system",
        price: "quoted",
      },
    ],
    monthlyIncludes:
      "Use of the system, hosting, backups, updates, support and AI, within monthly allowances: 15 staff users, 40 outside users, 8 live projects, 50 AI-read letters, 500 AI questions, 20 GB of storage and 8 support hours. Beyond them, set rates apply, such as RM 100 a month for each extra staff user.",
    termsAllowances:
      "The monthly fee includes set allowances for users, live projects, AI use, storage and support hours. Use beyond them is charged at agreed rates.",
  },
};
