"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { QuoteCopy } from "@/data/quote";
import { calc, clampBuild, clampWeeks, discoveryFor } from "@/lib/quote/calc";
import type { QuotePreset } from "@/lib/quote/db/schema";
import { fill, lengthText, num, percent, readyText, rm, weeksText } from "@/lib/quote/format";
import type { QuoteRules } from "@/lib/quote/rules/types";
import { Rich } from "./rich";

type Ctx = Record<string, string | number>;

interface Props {
  /** The quote's own snapshot. This component holds no figures of its own. */
  rules: QuoteRules;
  quotedWeeks: number;
  presets: QuotePreset[];
  copy: Pick<QuoteCopy, "calc" | "options" | "budget" | "plan">;
  /** The values that do not move with the sliders, from buildCopyContext(). */
  ctx: Ctx;
}

/**
 * The interactive part of the quote: the two inputs and every section whose
 * figures follow them. Element ids match docs/reference/fee-calculator.html so
 * the end-to-end test can compare the two figure by figure.
 */
export function QuoteCalculator({ rules, quotedWeeks, presets, copy, ctx: base }: Props) {
  const startBuild = presets[0].build;
  const [build, setBuildState] = useState(startBuild);
  const [weeks, setWeeksState] = useState(quotedWeeks);
  const [text, setText] = useState(num(startBuild));
  const [hint, setHint] = useState<string | null>(null);
  const [live, setLive] = useState("");

  const d = discoveryFor(rules, weeks);
  const c = useMemo(() => calc(rules, build, discoveryFor(rules, weeks)), [rules, build, weeks]);
  const T = rules.termMonths;
  const { calc: k, options: o, budget: b, plan: p } = copy;

  const notes = k.step1.notes;
  const discNote =
    weeks === quotedWeeks
      ? notes.quoted
      : weeks === 1
        ? notes.one
        : weeks < quotedWeeks
          ? notes.smaller
          : notes.wider;

  const ctx: Ctx = {
    ...base,
    discNote,
    discFee: rm(d.fee),
    length: lengthText(d.weeks),
    discWeeks: weeksText(d.weeks),
    build: rm(c.build),
    price: rm(c.price),
    buildWeeks: weeksText(c.buildWeeks),
    own: rm(c.own),
    run: rm(c.run),
    fee: rm(c.fee),
    feeAfter: rm(c.feeAfter),
    deposit: rm(c.deposit),
    useLine: rm(c.useLine),
    lineATotal: rm(c.lineA * T),
    runTotal: rm(c.run * T),
  };

  const liveText = fill(k.live, ctx);
  useEffect(() => {
    const timer = setTimeout(() => setLive(liveText), 700);
    return () => clearTimeout(timer);
  }, [liveText]);

  function setBuild(n: number, keepText = false) {
    const next = clampBuild(rules, Math.round(n));
    setBuildState(next);
    if (!keepText) setText(num(next));
  }

  function onType(value: string) {
    setText(value);
    const digits = value.split(".")[0].replace(/\D/g, "");
    if (!digits) return;
    const typed = parseInt(digits, 10);
    const outside = typed < rules.minBuild || typed > rules.maxBuild;
    setHint(
      outside
        ? fill(k.step2.hint, {
            min: rm(rules.minBuild),
            max: rm(rules.maxBuild),
            shown: rm(clampBuild(rules, typed)),
          })
        : null
    );
    setBuild(typed, true);
  }

  const discPills = [...new Set([1, quotedWeeks])];
  const years = [1, 2, 3, 4, 5];

  return (
    <>
      <div className="wrap">
        <div className="card price">
          <div>
            <label className="eyebrow" htmlFor="disc-range">
              {k.step1.label}
            </label>
            <p className="small step-note">{k.step1.note}</p>
            <p className="disc-fig">
              <span className="fig" id="disc-fee">
                {rm(d.fee)}
              </span>
              <span id="disc-len">{fill(k.step1.length, ctx)}</span>
            </p>
            <input
              id="disc-range"
              type="range"
              min={1}
              max={rules.discovery.maxWeeks}
              step={1}
              value={weeks}
              aria-describedby="disc-help"
              onChange={(e) => setWeeksState(clampWeeks(rules, Number(e.target.value)))}
            />
            <div className="ends">
              <span id="disc-min">{weeksText(1)}</span>
              <span id="disc-max">{lengthText(rules.discovery.maxWeeks)}</span>
            </div>
            <div className="presets" id="discs" role="group" aria-label={k.step1.group}>
              {discPills.map((w) => (
                <button
                  key={w}
                  type="button"
                  id={`disc-${w}`}
                  aria-pressed={w === weeks}
                  onClick={() => setWeeksState(w)}
                >
                  {weeksText(w)}
                  <b>{rm(discoveryFor(rules, w).fee)}</b>
                </button>
              ))}
            </div>
            <p className="small help" id="disc-help">
              {fill(k.step1.help, ctx)}
            </p>
          </div>
          <div>
            <label className="eyebrow" htmlFor="amount">
              {k.step2.label}
            </label>
            <p className="small step-note">{k.step2.note}</p>
            <div className="field">
              <span aria-hidden="true">{k.step2.currency}</span>
              <input
                id="amount"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                aria-describedby="amount-help amount-hint"
                value={text}
                onChange={(e) => onType(e.target.value)}
                onBlur={() => setText(num(build))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
            </div>
            <input
              id="amount-range"
              type="range"
              min={rules.minBuild}
              max={rules.maxBuild}
              step={1000}
              value={build}
              aria-label={k.step2.slider}
              onChange={(e) => {
                setHint(null);
                setBuild(Number(e.target.value));
              }}
            />
            <div className="ends">
              <span id="range-min">{rm(rules.minBuild)}</span>
              <span id="range-max">{rm(rules.maxBuild)}</span>
            </div>
            <div className="presets" id="presets" role="group" aria-label={k.step2.group}>
              {presets.map((preset, i) => (
                <button
                  key={i}
                  type="button"
                  id={`preset-${i}`}
                  aria-pressed={preset.build === build}
                  onClick={() => {
                    setHint(null);
                    setBuild(preset.build);
                  }}
                >
                  {preset.label}
                  <b>{rm(preset.build)}</b>
                </button>
              ))}
            </div>
            <p className="small help" id="amount-help">
              {fill(k.step2.help, ctx)}
            </p>
            <p className="small hint" id="amount-hint" role="status" hidden={!hint}>
              {hint}
            </p>
          </div>
          <div className="at">
            <dl>
              <div>
                <dt>{k.at.price}</dt>
                <dd>
                  <span className="total" id="at-price">
                    {rm(c.price)}
                  </span>
                  <small id="at-price-how">{fill(k.at.priceHow, ctx)}</small>
                </dd>
              </div>
              <div>
                <dt>{k.at.buildTime}</dt>
                <dd>
                  <span id="at-build-w">{fill(k.at.buildAbout, ctx)}</span>
                  <small id="at-build-after">{fill(k.at.buildAfter, ctx)}</small>
                </dd>
              </div>
              <div>
                <dt>{k.at.ready}</dt>
                <dd>
                  <span id="at-ready">{readyText(c.readyWeeks)}</span>
                  <small>{k.at.readyFrom}</small>
                </dd>
              </div>
            </dl>
            <p className="small">{fill(k.at.note, ctx)}</p>
          </div>
        </div>
        <p className="sr" id="live" aria-live="polite">
          {live}
        </p>
      </div>

      <section className="wrap sec" aria-labelledby="opt-h">
        <h2 id="opt-h">{o.title}</h2>
        <p className="sec-lead">{o.lead}</p>
        <div className="options">
          <article className="card opt">
            <p className="eyebrow">{o.o1.eyebrow}</p>
            <h3>{o.o1.title}</h3>
            <p className="desc">{fill(o.o1.desc, ctx)}</p>
            <div className="kv">
              <p className="k">{o.dev}</p>
              <span className="fig big" id="o1-dev">
                {rm(c.price)}
              </span>
              <span className="small" id="o1-how">
                {fill(o.o1.how, ctx)}
              </span>
            </div>
            <div className="kv">
              <p className="k">{o.month}</p>
              <span className="fig mid" id="o1-month">
                {rm(c.run)}
              </span>
              <span className="small">{o.supportNote}</span>
            </div>
            <div className="kv">
              <p className="k">{o.first}</p>
              <span className="fig mid" id="o1-first">
                {rm(c.licenceTotal(12))}
              </span>
              <span className="small">{o.firstNote}</span>
            </div>
          </article>
          <article className="card opt">
            <p className="eyebrow">{o.o2.eyebrow}</p>
            <h3>{o.o2.title}</h3>
            <p className="desc">{fill(o.o2.desc, ctx)}</p>
            <div className="kv">
              <p className="k">{o.dev}</p>
              <span className="fig big" id="o2-dev">
                {rm(c.own)}
              </span>
              <span className="small" id="o2-how">
                {fill(o.o2.how, ctx)}
              </span>
            </div>
            <div className="kv">
              <p className="k">{o.month}</p>
              <span className="fig mid" id="o2-month">
                {rm(c.run)}
              </span>
              <span className="small">{o.supportNote}</span>
            </div>
            <div className="kv">
              <p className="k">{o.first}</p>
              <span className="fig mid" id="o2-first">
                {rm(c.ownTotal(12))}
              </span>
              <span className="small">{o.firstNote}</span>
            </div>
          </article>
          <article className="card opt featured">
            <p className="eyebrow">{o.o3.eyebrow}</p>
            <h3>{o.o3.title}</h3>
            <p className="desc">{fill(o.o3.desc, ctx)}</p>
            <div className="kv">
              <p className="k">{o.dev}</p>
              <span className="fig big">{o.o3.zero}</span>
              <span className="small">{o.o3.zeroNote}</span>
            </div>
            <div className="kv">
              <p className="k">{o.month}</p>
              <span className="fig mid" id="o3-month">
                {rm(c.fee)}
              </span>
              <span className="small" id="o3-how">
                {fill(o.o3.how, ctx)}
              </span>
              <span className="small" id="o3-deposit">
                {fill(o.o3.deposit, ctx)}
              </span>
            </div>
            <div className="kv">
              <p className="k">{o.first}</p>
              <span className="fig mid" id="o3-first">
                {rm(c.plan(12))}
              </span>
              <span className="small">{o.o3.firstNote}</span>
            </div>
          </article>
        </div>
      </section>

      <section className="wrap sec" aria-labelledby="bud-h">
        <h2 id="bud-h">{b.title}</h2>
        <p className="sec-lead">{b.lead}</p>
        <div className="card budget">
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <td></td>
                  {b.cols.map(([option, name]) => (
                    <th key={option} scope="col" className="eyebrow">
                      {option}
                      <span>{name}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{b.dev}</th>
                  <td className="fig" id="b1-dev">
                    {num(c.price)}
                  </td>
                  <td className="fig" id="b2-dev">
                    {num(c.own)}
                  </td>
                  <td className="fig">0</td>
                </tr>
                {years.map((y) => (
                  <tr key={y}>
                    <th scope="row">{fill(b.year, { n: y })}</th>
                    <td className="fig" id={`b1-y${y}`}>
                      {num(c.supportYear)}
                    </td>
                    <td className="fig" id={`b2-y${y}`}>
                      {num(c.supportYear)}
                    </td>
                    <td className="fig" id={`b3-y${y}`}>
                      {num(c.planYear(y))}
                    </td>
                  </tr>
                ))}
                <tr className="total">
                  <th scope="row">{b.total3}</th>
                  <td className="fig" id="b1-t3">
                    {num(c.licenceTotal(36))}
                  </td>
                  <td className="fig" id="b2-t3">
                    {num(c.ownTotal(36))}
                  </td>
                  <td className="fig" id="b3-t3">
                    {num(c.plan(36))}
                  </td>
                </tr>
                <tr className="total">
                  <th scope="row">{b.total5}</th>
                  <td className="fig" id="b1-t5">
                    {num(c.licenceTotal(60))}
                  </td>
                  <td className="fig" id="b2-t5">
                    {num(c.ownTotal(60))}
                  </td>
                  <td className="fig" id="b3-t5">
                    {num(c.plan(60))}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <p className="note small">
          <Rich text={b.note} ctx={ctx} />
        </p>
      </section>

      <section className="wrap sec" aria-labelledby="plan-h">
        <h2 id="plan-h">{p.title}</h2>
        <p className="sec-lead">{p.lead}</p>
        <div className="duo">
          <div className="card">
            <h3>{p.worked.title}</h3>
            <table className="sched" aria-label={p.worked.aria}>
              <tbody>
                <tr>
                  <td>A</td>
                  <th scope="row">
                    {fill(p.worked.a, ctx)}
                    <small id="line-a-how">{fill(p.worked.aHow, ctx)}</small>
                  </th>
                  <td className="fig" id="line-a">
                    {rm(c.lineA)}
                  </td>
                </tr>
                <tr>
                  <td>B</td>
                  <th scope="row">
                    {fill(p.worked.b, ctx)}
                    <small id="line-b-how">
                      {fill(c.atMinimum ? p.worked.bMinimum : p.worked.bRate, ctx)}
                    </small>
                  </th>
                  <td className="fig" id="line-b">
                    {rm(c.run)}
                  </td>
                </tr>
                <tr className="total">
                  <td></td>
                  <th scope="row">{p.worked.total}</th>
                  <td className="fig" id="line-total">
                    {rm(c.fee)}
                  </td>
                </tr>
              </tbody>
            </table>
            <h3 className="when">{p.when.title}</h3>
            <table className="pay" aria-label={p.when.aria}>
              <tbody>
                <tr>
                  <th scope="row">
                    {p.when.signing}
                    <small id="dep-note">{fill(p.when.signingNote, ctx)}</small>
                  </th>
                  <td className="fig" id="dep">
                    {rm(c.deposit)}
                  </td>
                </tr>
                <tr>
                  <th scope="row">
                    <span id="pay-free">{fill(p.when.free, ctx)}</span>
                    <small>{p.when.freeNote}</small>
                  </th>
                  <td className="fig">{p.when.nothing}</td>
                </tr>
                <tr>
                  <th scope="row" id="pay-term">
                    {fill(p.when.term, ctx)}
                  </th>
                  <td className="fig">
                    <PerMonth id="pay-fee" amount={rm(c.fee)} template={p.when.perMonth} />
                  </td>
                </tr>
                <tr>
                  <th scope="row">
                    {fill(p.when.after, ctx)}
                    <small>
                      <UseLine template={p.when.afterNote} amount={rm(c.useLine)} />
                    </small>
                  </th>
                  <td className="fig">
                    <PerMonth id="fee-after" amount={rm(c.feeAfter)} template={p.when.perMonth} />
                  </td>
                </tr>
                <tr className="total">
                  <th scope="row">
                    {fill(p.when.total, ctx)}
                    <small id="pay-total-how">{fill(p.when.totalHow, ctx)}</small>
                  </th>
                  <td className="fig" id="pay-total">
                    {rm(c.plan(T))}
                  </td>
                </tr>
              </tbody>
            </table>
            <p className="small">{fill(p.when.minTerm, ctx)}</p>
          </div>
          <div className="card">
            <h3>{p.later.title}</h3>
            <p className="small">{p.later.lead}</p>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {p.later.cols.map((col) => (
                      <th key={col} scope="col" className="eyebrow">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {p.later.rows.map(([m, label]) => {
                    const price = c.buyout(m);
                    const share = percent(price / c.price);
                    return (
                      <tr key={m}>
                        <th scope="row">{label}</th>
                        <td>
                          <span className="share">
                            <span
                              className="bar"
                              id={`bar-${m}`}
                              aria-hidden="true"
                              style={{ "--w": share } as CSSProperties}
                            >
                              <i></i>
                            </span>
                            <span className="fig" id={`sh-${m}`}>
                              {share}
                            </span>
                          </span>
                        </td>
                        <td className="fig" id={`bo-${m}`}>
                          {rm(price)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="small">
              <Rich text={p.later.note} ctx={ctx} />
            </p>
          </div>
        </div>
      </section>
    </>
  );
}

/** "RM 2,900 a month", with the amount in its own element as in the reference. */
function PerMonth({ id, amount, template }: { id: string; amount: string; template: string }) {
  const [before, after] = template.split("{amount|fig}");
  return (
    <>
      {before}
      <span id={id}>{amount}</span>
      {after}
    </>
  );
}

function UseLine({ template, amount }: { template: string; amount: string }) {
  const [before, after] = template.split("{useLine}");
  return (
    <>
      {before}
      <span id="use-line">{amount}</span>
      {after}
    </>
  );
}
