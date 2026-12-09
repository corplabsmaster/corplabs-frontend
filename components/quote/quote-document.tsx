import { quoteCopyFor } from "@/data/quote";
import { quoteGate } from "@/data/quote/gate";
import { discoveryFor, stagedFee } from "@/lib/quote/calc";
import { buildCopyContext, type CopyContext } from "@/lib/quote/copy";
import type { TrainingRow } from "@/lib/quote/db/schema";
import { fill, rm } from "@/lib/quote/format";
import type { QuoteRules } from "@/lib/quote/rules/types";
import type { ViewerRequestResult } from "@/lib/quote/lifecycle";
import type { QuoteRow } from "@/lib/quote/service";
import { CopyProtection } from "./copy-protection";
import { QuoteCalculator } from "./quote-calculator";
import { RequestButton } from "./request-button";
import { Rich } from "./rich";

/**
 * A quote, rendered for one signed-in viewer. Server component: the copy, the
 * client's details and the rules snapshot exist only in this response, which
 * is built after the gate. Only the calculator and the copy protection run in
 * the browser, and they receive their data as props.
 */
export function QuoteDocument({
  quote,
  viewerEmail,
  startDiscovery,
  discoveryAsked,
}: {
  quote: QuoteRow;
  viewerEmail: string;
  startDiscovery: () => Promise<ViewerRequestResult>;
  /** This viewer has already pressed "Start discovery". */
  discoveryAsked: boolean;
}) {
  const rules = quote.rulesSnapshot;
  const copy = quoteCopyFor(quote.rulesVersion);
  const ctx = buildCopyContext(quote, viewerEmail, copy);
  const over = quote.copyOverrides ?? {};
  const { header, hero, training, faq, terms, footer, protect } = copy;

  const price = (row: TrainingRow) =>
    typeof row.price === "string" ? training.words[row.price] : rm(row.price.hours * rules.hourly);
  const TrainingLine = ({ row }: { row: TrainingRow }) => (
    <tr>
      <th scope="row">
        {row.title}
        <small>{row.detail}</small>
      </th>
      <td className="fig">{price(row)}</td>
    </tr>
  );

  return (
    <div className="quote quote-protected">
      <header className="wrap top">
        <div className="brand">
          <img src="/logo-neg.png" alt="" width={40} height={40} />
          {header.brand}
        </div>
        <div className="refs">
          <p className="ref conf" role="note">
            <span>{fill(header.confidential, ctx)}</span>
          </p>
          <p className="ref" role="note">
            {header.reference}
          </p>
        </div>
      </header>
      <div className="wrap hero">
        <p className="eyebrow">{fill(hero.eyebrow, ctx)}</p>
        <h1>
          {hero.titleLead} <span className="grad">&lt;{quote.project}&gt;</span>
        </h1>
        <p className="lead">{hero.lead}</p>
        <p className="guide">
          <Rich text={hero.guide} ctx={ctx} />
        </p>
      </div>

      <QuoteCalculator
        rules={rules}
        quotedWeeks={quote.discoveryWeeks}
        presets={quote.presets}
        copy={{ calc: copy.calc, options: copy.options, budget: copy.budget, plan: copy.plan }}
        ctx={ctx}
      />

      <section className="wrap sec" aria-labelledby="train-h">
        <h2 id="train-h">{training.title}</h2>
        <p className="sec-lead">{training.lead}</p>
        <div className="card budget">
          <div className="scroll">
            <table className="train">
              <thead>
                <tr>
                  {training.cols.map((col) => (
                    <th key={col} scope="col" className="eyebrow">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <TrainingLine row={training.included} />
                <tr className="sub">
                  <th scope="colgroup" colSpan={2} className="eyebrow">
                    {training.optional}
                  </th>
                </tr>
                {(over.trainingRows ?? training.rows).map((row) => (
                  <TrainingLine key={row.title} row={row} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p className="note small">{fill(training.note, ctx)}</p>
      </section>

      <section className="wrap sec" aria-labelledby="faq-h">
        <h2 id="faq-h">{faq.title}</h2>
        <p className="sec-lead">{faq.lead}</p>
        <div className="faq">
          {faq.groups.map((group, g) => (
            <div className="faq-group" key={group.title}>
              <h3>{group.title}</h3>
              {group.items.map((item, i) => (
                <details key={item.q} open={g === 0 && i === 0}>
                  <summary>{fill(item.q, ctx)}</summary>
                  <div className="answer">
                    {item.a.map((block, n) => {
                      if (block === "@example") {
                        return <ExampleTable key={n} rules={rules} ctx={ctx} copy={faq.example} />;
                      }
                      if (block === "@monthlyIncludes") {
                        // Per-quote wording is plain text: no placeholders to fill.
                        return <p key={n}>{over.monthlyIncludes ?? faq.monthlyIncludes}</p>;
                      }
                      return (
                        <p key={n}>
                          <Rich text={block} ctx={ctx} />
                        </p>
                      );
                    })}
                  </div>
                </details>
              ))}
            </div>
          ))}
        </div>
      </section>

      <section className="wrap sec" aria-labelledby="terms-h">
        <h2 id="terms-h">{terms.title}</h2>
        <ul className="terms">
          {terms.items.map((item, i) => (
            <li key={i} className={i === terms.items.length - 1 ? "conf" : undefined}>
              {item === "@allowances" ? (over.termsAllowances ?? terms.allowances) : fill(item, ctx)}
            </li>
          ))}
        </ul>
      </section>

      <section className="wrap sec" aria-labelledby="start-h">
        <div className="card start">
          <h2 id="start-h">{quoteGate.discovery.title}</h2>
          <p className="sec-lead">{quoteGate.discovery.lead}</p>
          <RequestButton action={startDiscovery} copy={quoteGate.discovery.request} asked={discoveryAsked} />
        </div>
      </section>
      <footer className="foot">
        <p className="wrap small">
          <Rich text={footer.prepared} ctx={ctx} />
        </p>
        <p className="wrap small conf">
          <Rich text={footer.confidential} ctx={ctx} />
        </p>
      </footer>

      <CopyProtection
        lines={protect.watermark.map((line) => fill(line, ctx))}
        toast={fill(protect.toast, ctx)}
        consoleTitle={fill(protect.consoleTitle, ctx)}
        consoleLines={protect.console.map((line) => fill(line, ctx))}
      />
    </div>
  );
}

/** The worked example: a first phase, then a feature that goes live later. */
function ExampleTable({
  rules,
  ctx,
  copy,
}: {
  rules: QuoteRules;
  ctx: CopyContext;
  copy: { cols: string[]; rows: string[] };
}) {
  const ex = rules.example;
  const T = rules.termMonths;
  const first = discoveryFor(rules, ex.discoveryWeeks).fee + ex.build;
  const lines = [
    { price: first, build: ex.build, start: 1 },
    { price: ex.extra, build: ex.extra, start: ex.month },
  ];
  // One month from inside each period the rows describe.
  const months = [1, ex.month, T + 1, ex.month + T];
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {copy.cols.map((col) => (
              <th key={col} scope="col" className="eyebrow">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody id="ex-rows">
          {copy.rows.map((row, i) => (
            <tr key={i}>
              <th scope="row">{fill(row, ctx)}</th>
              <td className="fig">{rm(stagedFee(rules, lines, months[i]))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
