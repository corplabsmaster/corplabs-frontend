import type { TrainingRow } from "@/lib/quote/db/schema";

/**
 * Copy for the client quote page, version 1 — paired with rules v1
 * (lib/quote/rules/v1.ts). A quote renders the copy version that matches its
 * rules snapshot, so NEVER edit this file once a quote has been sent: a new
 * wording goes in v2.ts alongside new rules.
 *
 * `{name}` is filled from the quote (see lib/quote/copy.ts); `{name|fig}` sets
 * the value as a figure; `**text**` is emphasis; `[text](url)` is a link.
 * Figures that restate a rule (36 months, 30%, RM 1,500) are placeholders, so
 * the prose cannot disagree with the numbers.
 */
export const QUOTE_COPY_V1 = {
  header: {
    brand: "Corplabs",
    confidential: "Confidential · ID {docId}",
    reference: "Reference only · Not a quotation",
  },
  hero: {
    eyebrow: "Prepared for {client} · {date}",
    titleLead: "Plan Your Budget for",
    lead: "Pick your discovery and enter an estimated build price to compare three ways of paying, and see what to set aside for each.",
    guide:
      "**These figures are a guide.** The discovery fee is fixed before we start. We fix the build price at the end of discovery, and every figure here follows from the two.",
  },
  presetNote: {
    one: "With the {discFee} discovery it comes to the {totals} in our estimate.",
    many: "With the {discFee} discovery they come to the {totals} in our estimate.",
  },
  calc: {
    step1: {
      label: "Step 1 · Discovery",
      note: "A fixed fee, agreed before we start. It does not change with the build.",
      length: "for {length}",
      group: "Common discovery lengths",
      help: "{discNote} Discovery is {weeklyRate} a week, with a minimum of {discLight}.",
      notes: {
        quoted: "For the scope in our estimate.",
        one: "For one workflow and one team.",
        smaller: "For a smaller scope than our estimate.",
        wider: "For a wider scope than our estimate, agreed in writing before we start.",
      },
    },
    step2: {
      label: "Step 2 · Estimated build",
      note: "Our estimate for now. We fix it at the end of discovery.",
      currency: "RM",
      slider: "Estimated build, slider",
      group: "Our build estimates so far",
      help: "The buttons are our build estimates so far. {presetNote}",
      hint: "This calculator covers builds from {min} to {max}. Showing {shown}.",
    },
    at: {
      price: "Price of your system",
      priceHow: "{discFee} discovery + {build} build",
      buildTime: "Build time",
      buildAbout: "About {buildWeeks}",
      buildAfter: "after {discWeeks} of discovery",
      ready: "Ready in",
      readyFrom: "from the start of discovery",
      note: "Timings assume one continuous build and are confirmed at discovery. The minimum build is {minBuild}, however small the scope.",
    },
    live: "Price {price}. Option 1: {price}. Option 2: {own}. Monthly plan: {fee} a month.",
  },
  options: {
    title: "Three Ways to Pay",
    lead: "Each option covers the same system. They differ in when you pay and what you hold at the end.",
    dev: "Development fee",
    month: "Then each month",
    first: "Budget for the first year",
    supportNote: "for support, plus hosting and AI at cost",
    firstNote: "development fee plus 12 months",
    o1: {
      eyebrow: "Option 1",
      title: "Buy With a Licence",
      desc: "You pay for development. We keep the source code, and you hold a permanent licence to use the system.",
      how: "{discFee} discovery + {build} build",
    },
    o2: {
      eyebrow: "Option 2",
      title: "Buy and Own the Code",
      desc: "You pay for development plus {ownPct} of the build cost. All source code and IP pass to you.",
      how: "{price} + {ownPct} of the {build} build",
    },
    o3: {
      eyebrow: "Option 3",
      title: "Monthly Plan",
      desc: "You pay nothing for development. A monthly fee starts when the system goes live, and we own and run the software.",
      zero: "RM 0",
      zeroNote: "we fund discovery and the build",
      how: "for the first {term} months, then {feeAfter}",
      deposit: "the first {depositMonths} months ({deposit}) are paid at signing",
      firstNote: "12 months of the fee",
    },
  },
  budget: {
    title: "Budget by Year",
    lead: "What to set aside under each option, year by year from go-live. All figures are in RM.",
    cols: [
      ["Option 1", "Licence"],
      ["Option 2", "Own the code"],
      ["Option 3", "Monthly plan"],
    ],
    dev: "Development fee",
    year: "Year {n}",
    total3: "Total, first 3 years",
    total5: "Total, first 5 years",
    note: "Options 1 and 2 count support at {run|fig} a month. Hosting and AI are charged at cost on top. The monthly plan includes them, within its allowances. Over the first 3 years the monthly plan costs about the same as option 1, with nothing paid for development.",
  },
  plan: {
    title: "Inside the Monthly Plan",
    lead: "How we work out the monthly fee, and what it costs to buy the system later.",
    worked: {
      title: "How the Monthly Fee Is Worked Out",
      aria: "How the monthly fee is made up",
      a: "Paying for the system: its price spread over {term} months, with no interest",
      aHow: "{price} ÷ {term}, rounded",
      b: "Running it: hosting, backups, updates, {supportHours} hours of support and the AI allowance",
      bMinimum: "The minimum. Support alone is {supportHours} hours at {hourly}, which is {supportHoursCost}.",
      bRate: "{supportPct} of the {build} build a year, billed monthly.",
      total: "Monthly fee, A plus B",
    },
    when: {
      title: "What You Pay, and When",
      aria: "What you pay, and when",
      signing: "At signing",
      signingNote: "your first {depositMonths} months, paid up front",
      free: "Months 1 to {depositMonths} after go-live",
      freeNote: "already covered by the payment at signing",
      nothing: "Nothing",
      term: "Months {depositNext} to {term}",
      perMonth: "{amount|fig} a month",
      after: "From month {termNext}",
      afterNote: "line A is paid off and replaced by {useLine} a month for continued use",
      total: "Total over the first {term} months",
      totalHow: "{lineATotal} for the system, {runTotal} for running it",
      minTerm: "The minimum term is {term} months from go-live.",
    },
    later: {
      title: "Buying Later",
      lead: "You can move from the monthly plan to a permanent licence at any time. The price falls the longer the plan has run.",
      cols: ["When you buy", "Share of price", "Price"],
      /** Months into the plan, and the row label. */
      rows: [
        [0, "At the start"],
        [12, "After 1 year"],
        [24, "After 2 years"],
        [36, "After 3 years or later"],
      ] as [number, string][],
      note: "After buying, the monthly cost is {run|fig} for support, plus hosting and AI at cost. Ownership of the source code is quoted separately.",
    },
  },
  training: {
    title: "Training and Rollout",
    lead: "Each stage comes with launch training. Everything after that is optional: you can train your own team from the launch session and the guide, or book more from us by the hour.",
    cols: ["Training", "Price"],
    included: {
      title: "Launch training, each stage",
      detail: "One live session of up to 2 hours for your team, and a short user guide",
      price: "included",
    } as TrainingRow,
    optional: "Optional, only if you want it",
    /** Neutral wording. A quote can replace these rows (copy_overrides.trainingRows). */
    rows: [
      { title: "Extra session, online", detail: "Up to 2 hours for any team or topic", price: { hours: 2 } },
      { title: "Half day at your office", detail: "4 hours, hands-on with your own work", price: { hours: 4 } },
      { title: "Full day at your office", detail: "8 hours, hands-on with your own work", price: { hours: 8 } },
      {
        title: "Session for outside users",
        detail: "One hour online for people outside your team, with a one-page guide",
        price: { hours: 1 },
      },
      {
        title: "Loading your existing records",
        detail: "We set up your current records in the system",
        price: "quoted",
      },
    ] as TrainingRow[],
    words: { included: "Included", quoted: "Quoted" },
    note: "You do not have to buy any extra training. If you do, it is {hourly} an hour, the same rate as extra support, under all three options. On-site prices cover the Klang Valley, and travel beyond it is charged at cost.",
  },
  faq: {
    title: "Questions You May Ask",
    lead: "Short answers to what clients usually ask before choosing. Open any question to read it.",
    /** Neutral wording. A quote can replace it (copy_overrides.monthlyIncludes). */
    monthlyIncludes:
      "Use of the system, hosting, backups, updates, support and AI, within monthly allowances for users, AI use, storage and support hours. Your quotation lists each allowance and the rate for use beyond it.",
    example: {
      cols: ["Period", "Monthly fee"],
      rows: [
        "Months 1 to {exBefore}: first phase",
        "Months {exMonth} to {term}: first phase and new feature",
        "Months {termNext} to {exFirstEnd}: first phase paid off",
        "From month {exBothOff}: both paid off",
      ],
    },
    /**
     * An answer is a list of paragraphs. Two markers stand for blocks that are
     * built from the quote: "@example" (the staged-fee table) and
     * "@monthlyIncludes" (the allowances answer above, or its override).
     */
    groups: [
      {
        title: "The Price",
        items: [
          {
            q: "How do you set the price of our system?",
            a: [
              "The price has two parts. The discovery fee is fixed and agreed before we start. The build is priced from the scope, module by module: discovery ends with a written scope and a price for each module, with the effort in days. The same price applies to all three options.",
            ],
          },
          {
            q: "How is the discovery fee set, and how much should we prepare?",
            a: [
              "By how much there is to map: the workflows, teams and systems involved. We agree it with you before discovery starts, so you know the figure before you commit. It is {weeklyRate} a week, with a minimum of {discLight}. That makes {discLight} for {lightWeeks} covering one workflow and one team, and {discDefault} for the {defaultWeeks} the scope in our estimate needs. A wider scope needs a longer discovery at the same weekly rate, for example {discLong} for {longWeeks}.",
            ],
          },
          {
            q: "What if the build turns out smaller or bigger than today's estimate?",
            a: [
              "The discovery fee stays as agreed. It never changes with the result. The build is priced from the scope that discovery finds, so it can land below or above the figure you enter here. It cannot go above the cap we have given you, and the minimum build is {minBuild}.",
            ],
          },
          {
            q: "What if discovery takes longer than planned?",
            a: [
              "The fee does not change. If we need more time to finish what we agreed to map, you pay nothing extra and we give you the new date straight away. If your documents or decisions arrive late, the finish date moves by the same number of days. If you ask us to map more than we agreed, we quote the extra time first, at {weeklyRate} a week, and carry on only with your written approval. We report progress every week, so you hear about any delay early.",
            ],
          },
          {
            q: "How do we know the price is fair?",
            a: [
              "You can check it three ways. Our tiers and starting prices are published on [our site](https://www.corplabs.co/corpcode). The quote is itemised, so you can question any line or leave a module out. And you can show the discovery outputs to another vendor. They are yours under options 1 and 2. Under the monthly plan you can keep them by paying the discovery fee.",
            ],
          },
          {
            q: "Can the price go up after we agree it?",
            a: [
              "No. We fix the build price at the end of discovery. {capNote} Anything new is quoted as a written change request and goes ahead only when you approve it.",
            ],
          },
          {
            q: "What if we have a fixed budget?",
            a: [
              "Tell us the figure and we fit the scope to it. Each module has its own price, so you choose what goes into the first phase and what waits.",
            ],
          },
          {
            q: "What is the minimum, and how fast can a small system be ready?",
            a: [
              "The minimum build is {minBuild}. With a discovery of {lightWeeks} at {discLight}, the smallest system comes to {minTotal} and is usually ready in about {minWeeks} weeks. If your scope needs less work than that, the minimum still applies and you get it sooner.",
            ],
          },
          {
            q: "What is discovery, and who pays for it?",
            a: [
              "The first stage, where we map how you work and agree the scope, screens, technical plan and fixed build price. Under options 1 and 2 you pay its fee as the first stage. Under the monthly plan we pay for it up front and recover it through line A, like the rest of the price.",
            ],
          },
          { q: "How long until we can use the system?", a: ["{timelineNote}"] },
          {
            q: "Is this calculator a quotation?",
            a: [
              "No. It is a guide for planning. Your quotation comes at the end of discovery, and the signed agreement sets the final terms.",
            ],
          },
          {
            q: "Is service tax added?",
            a: ["No. We are not registered for SST, so no service tax is charged."],
          },
        ],
      },
      {
        title: "Choosing an Option",
        items: [
          {
            q: "Which option suits us?",
            a: [
              "Option 1 fits if you can fund the build now and only need to use the system. Option 2 fits if you want to change the code yourselves or offer the system to other firms. The monthly plan fits if you would rather keep cash in the business. Over three years, option 1 and the monthly plan cost about the same.",
            ],
          },
          {
            q: "What does the extra {ownPct} in option 2 buy?",
            a: [
              "The source code and the IP. You can host the system anywhere, change it with any developer, and treat it as your own product. Tools we built before your project stay licensed to you. They are not transferred.",
            ],
          },
          {
            q: "Can we offer the system to other firms?",
            a: [
              "Under option 2, yes. The code is yours. Under options 1 and 3, your licence covers your own business. In either case, getting the system ready for other firms (separate workspaces, sign-up, billing) is further work that we quote separately.",
            ],
          },
          {
            q: "Will Corplabs offer the same system to others?",
            a: [
              "Under the monthly plan we own the software and may offer it to other firms. Under option 1 we also keep the source code. Under option 2 the code and IP pass to you, so only you decide. Your data and documents are never shared under any option.",
            ],
          },
          {
            q: "Can we change option later?",
            a: [
              "From the monthly plan you can move to a licence at any time, at the price shown under Buying Later. You choose between options 1 and 2 before the final payment. A later move to full ownership is quoted at the time.",
            ],
          },
        ],
      },
      {
        title: "The Monthly Plan",
        items: [
          {
            q: "Why is there no development fee? What is the catch?",
            a: [
              "We fund the build and recover it through the monthly fee. In return you commit to {term} months, pay your first {depositMonths} months at signing, and we own the software. If you later want to hold it yourselves, you can buy a licence.",
            ],
          },
          {
            q: "Is there interest in the monthly fee?",
            a: [
              "No. Line A is the price divided by {term}. Over {term} months you pay the price once, plus the running line.",
            ],
          },
          {
            q: "When do we start paying?",
            a: [
              "You pay your first {depositMonths} months at signing. That payment covers months 1 to {depositMonths} after the system goes live, so the next payment is due in month {depositNext}. Nothing else is paid during discovery or the build. If we fail to deliver, the payment is refunded in full.",
            ],
          },
          { q: "What does the monthly fee include?", a: ["@monthlyIncludes"] },
          {
            q: "Can the monthly fee go up?",
            a: [
              "Line A is fixed for its {term} months. The running line and the rates for extra use are reviewed once a year, or sooner if hosting or AI prices or the exchange rate move by more than 10%.",
            ],
          },
          {
            q: "What happens after {term} months?",
            a: [
              "Line A is paid off and replaced by a continued-use line at half its size, so the fee drops. You can carry on, buy a licence at half the price, or stop with nothing more to pay.",
            ],
          },
          {
            q: "What if we stop before {term} months?",
            a: [
              "The rest of the price becomes payable. Each month already paid counts as 1/{term}, so after 24 months a third of the price remains. You can export your data before access ends.",
            ],
          },
          {
            q: "What if we cancel before the system goes live?",
            a: [
              "Your commitment starts when you sign. If you cancel before go-live, the price of the work completed by then becomes payable, and the payment made at signing counts towards it.",
            ],
          },
        ],
      },
      {
        title: "Adding Features Later",
        items: [
          {
            q: "What if we want more features after the first phase?",
            a: [
              "We quote them the same way: scope, effort in days, fixed price. Under option 1 you pay that price when the feature is built. Under option 2 you pay it plus {ownPct}. Under the monthly plan it becomes its own line, the price divided by {term}, which starts when the feature goes live and runs for its own {term} months.",
            ],
          },
          {
            q: "Does a new feature change what we already pay?",
            a: [
              "No. The first phase keeps its own line and its own {term} months. Only the running line can rise, and only once the whole system is large enough for the {supportPct} support rule to pass the minimum.",
            ],
          },
          {
            q: "Can you show an example?",
            a: [
              "Take a {exFirst} first phase, then a {exExtra} feature that goes live in month {exMonth}. On the monthly plan:",
              "@example",
              "Under option 1 the same feature is {exExtra}, paid once. Under option 2 it is {exExtraOwn}. To see the totals for both together, add the feature to the build figure in the calculator.",
            ],
          },
        ],
      },
      {
        title: "Servers, Support and Your Data",
        items: [
          {
            q: "Who sets up and runs the servers?",
            a: [
              "We do, under every option. Setting them up is part of the build price. Under the monthly plan the hosting cost is included in your fee, within the allowances. Under options 1 and 2 you pay the hosting bill at cost plus 10%. If you own the code under option 2, you can also move it to your own hosting.",
            ],
          },
          {
            q: "How is the support fee set?",
            a: [
              "At {supportPct} of the build cost a year, billed monthly, with a minimum of {supportMin} a month. The minimum applies to builds of up to {supportEdge}.",
            ],
          },
          {
            q: "What does support cover?",
            a: [
              "Bug fixes, small changes, updates and monitoring, up to {supportHours} hours a month. New features are quoted separately. Under options 1 and 2, the first 60 days after launch are covered by a free warranty for bug fixes.",
            ],
          },
          {
            q: "Is training included, and do we have to buy more?",
            a: [
              "Each stage includes one live session of up to 2 hours for your team and a short user guide. Anything more is optional. Many teams train the rest of their people themselves. If you would rather we did it, extra sessions are {hourly} an hour, as set out under Training and Rollout.",
            ],
          },
          {
            q: "What will hosting and AI cost under options 1 and 2?",
            a: [
              "Both are charged at cost: hosting with a 10% handling fee, AI at the provider's price. We estimate them at the end of discovery. Under the monthly plan they are included, within the allowances.",
            ],
          },
          {
            q: "Who owns our data?",
            a: ["You do, under every option. You can export it at any time, including when a plan ends."],
          },
        ],
      },
    ],
  },
  terms: {
    title: "Terms Behind These Figures",
    /** Neutral wording. A quote can replace it (copy_overrides.termsAllowances). */
    allowances:
      "The monthly fee includes set allowances for users, AI use, storage and support hours. Use beyond them is charged at agreed rates.",
    /** "@allowances" stands for the line above, or its override. */
    items: [
      "Discovery is a fixed fee agreed before it starts: {weeklyRate} a week, with a minimum of {discLight}. The minimum build is {minBuild}, however small the scope.",
      "Under the monthly plan, the first {depositMonths} months are paid at signing and nothing else is paid before the system goes live. The minimum term is {term} months from go-live.",
      "If the monthly plan ends before month {term}, the rest of the price becomes payable. Each month already paid counts as 1/{term}.",
      "We own the software during the monthly plan. Your data stays yours and can be exported at any time.",
      "@allowances",
      "Support is {supportPct} of the build cost a year, with a minimum of {supportMin} a month.",
      "Under option 2, our existing reusable tools stay licensed to you. They are not transferred.",
      "Figures are rounded to the nearest {round}.",
      "This estimate is confidential. It is issued to {client} for its own evaluation, and may not be copied or shared outside {client} without our written consent. If it is, we may withdraw it.",
    ],
  },
  footer: {
    prepared:
      "Prepared by CPLABS Sdn Bhd (Corplabs). **For reference only.** We fix the build price at the end of discovery, and the signed agreement sets the final terms.",
    confidential: "**Confidential.** Issued to {client} for its own evaluation. Document ID {docId}.",
  },
  protect: {
    /** Printed across every screen. The first line names the signed-in viewer. */
    watermark: ["{viewer}", "ID {docId} · Confidential"],
    toast: "This estimate is confidential to {client}. Copying and printing are switched off.",
    consoleTitle: "Confidential · {docId}",
    console: [
      "This estimate was prepared by Corplabs for {client} only.",
      "Every screen is marked with {viewer} and document ID {docId}, so any copy or screenshot shows which issued copy it came from.",
      "It is issued on the condition that it is not copied or shared outside {client} without written consent from Corplabs. If it is, Corplabs may withdraw the estimate.",
    ],
  },
};

export type QuoteCopy = typeof QUOTE_COPY_V1;
