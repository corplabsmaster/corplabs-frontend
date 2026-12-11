"use client";

import { useActionState, useState } from "react";
import type { QuoteFormState } from "@/app/staff/actions";
import {
  CUSTOM_PICK,
  DEFAULT_TIMELINE_TEMPLATE,
  QUOTE_PACKAGES,
  TIMELINE_TEMPLATES,
  type TimelineTemplate,
} from "@/data/quote/packages";
import { staffCopy } from "@/data/quote/staff";
import { fill, num, rm } from "@/lib/quote/format";
import { capNoteFor, kindOfPick, timelineNoteFor, wholeAmount, type Estimate } from "@/lib/quote/notes";
import type { QuoteRules } from "@/lib/quote/rules/types";
// Types only: lib/quote/staff.ts is server code and must not reach the browser.
import type { QuoteFormField } from "@/lib/quote/staff";

const copy = staffCopy.form;

interface Props {
  action: (state: QuoteFormState, formData: FormData) => Promise<QuoteFormState>;
  /** Limits from the current rules, already worded, for the help text. */
  limits: { maxWeeks: number; minBuild: string; maxBuild: string };
  defaults: Record<string, string>;
  /** How many build-estimate rows to offer. */
  presetRows: number;
  /** The rules a new quote will be created with, for the note previews. */
  rules: QuoteRules;
}

interface Row {
  pick: string;
  label: string;
  build: string;
}

/**
 * The staff form that creates a quote. Estimates are picked from the standard
 * packages, and the two notes are written from the figures and shown as they
 * will read. Validation, and the notes that are saved, are the server's: this
 * shows its answer and a preview made by the same code.
 */
export function QuoteForm({ action, limits, defaults, presetRows, rules }: Props) {
  const [state, submit, pending] = useActionState(action, { errors: {}, values: defaults });
  const v = (name: string) => state.values[name] ?? "";
  const hasErrors = Object.keys(state.errors).length > 0;

  const [rows, setRows] = useState<Row[]>(() =>
    Array.from({ length: presetRows }, (_, i) => ({
      pick: v(`presetPick${i}`),
      label: v(`presetLabel${i}`),
      build: v(`presetBuild${i}`),
    }))
  );
  const [weeks, setWeeks] = useState(v("discoveryWeeks"));
  const [template, setTemplate] = useState<TimelineTemplate>(
    TIMELINE_TEMPLATES.find((t) => t === v("timelineTemplate")) ?? DEFAULT_TIMELINE_TEMPLATE
  );
  const [capManual, setCapManual] = useState(v("capNoteManual") === "yes");
  const [capText, setCapText] = useState(v("capNote"));
  const [timelineManual, setTimelineManual] = useState(v("timelineNoteManual") === "yes");
  const [timelineText, setTimelineText] = useState(v("timelineNote"));

  const setRow = (i: number, change: Partial<Row>) =>
    setRows((all) => all.map((row, n) => (n === i ? { ...row, ...change } : row)));
  const pickRow = (i: number, pick: string) => {
    const pack = QUOTE_PACKAGES.find((p) => p.id === pick);
    if (pack) setRow(i, { pick, label: pack.label, build: num(pack.build) });
    else if (pick === CUSTOM_PICK) setRow(i, { pick });
    else setRow(i, { pick: "", label: "", build: "" });
  };

  // The same reading of the form the server will make: rows with a usable amount.
  const discoveryWeeks = /^\d+$/.test(weeks.trim()) ? Number(weeks) : NaN;
  const weeksOk = discoveryWeeks >= 1 && discoveryWeeks <= limits.maxWeeks;
  const estimates: Estimate[] = rows
    .map((row) => ({ build: wholeAmount(row.build), kind: kindOfPick(row.pick) }))
    .filter((e) => e.build >= rules.minBuild && e.build <= rules.maxBuild);
  const ready = weeksOk && estimates.length > 0;
  const capPreview = ready ? capNoteFor(rules, discoveryWeeks, estimates) : null;
  const timelinePreview = ready ? timelineNoteFor(rules, discoveryWeeks, estimates, template) : null;

  const Field = ({
    name,
    rows: lines,
    type = "text",
    required = true,
  }: {
    name: QuoteFormField;
    rows?: number;
    type?: string;
    required?: boolean;
  }) => {
    const field = copy.fields[name];
    const error = state.errors[name];
    const common = {
      id: name,
      name,
      required,
      defaultValue: v(name),
      className: "gate-input",
      "aria-describedby": `${name}-help`,
      "aria-invalid": error ? true : undefined,
    };
    return (
      <div className="staff-field">
        <label htmlFor={name}>{field.label}</label>
        {lines ? <textarea {...common} rows={lines} /> : <input {...common} type={type} inputMode={type === "number" ? "numeric" : undefined} />}
        <p className="small" id={`${name}-help`}>
          {fill(field.help, limits)}
        </p>
        {error && (
          <p className="small gate-error" role="alert">
            {copy.errors[error] ?? error}
          </p>
        )}
      </div>
    );
  };

  /** A note the form writes itself: preview, or a text box once "edit manually" is ticked. */
  const Note = ({
    name,
    preview,
    missing,
    manual,
    setManual,
    text,
    setText,
    lines,
    children,
  }: {
    name: "capNote" | "timelineNote";
    preview: string | null;
    /** Shown in place of the preview when there is none. */
    missing: string;
    manual: boolean;
    setManual: (on: boolean) => void;
    text: string;
    setText: (text: string) => void;
    lines: number;
    children?: React.ReactNode;
  }) => {
    const field = copy.fields[name];
    const error = state.errors[name];
    return (
      <div className="staff-field">
        <label htmlFor={manual ? name : undefined} id={`${name}-label`}>
          {field.label}
        </label>
        <p className="small" id={`${name}-help`}>
          {field.help}
        </p>
        {!manual && children}
        {manual ? (
          <textarea
            className="gate-input"
            id={name}
            name={name}
            rows={lines}
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-describedby={`${name}-help`}
            aria-invalid={error ? true : undefined}
          />
        ) : (
          <div className="staff-preview" id={`${name}-preview`} aria-live="polite" aria-labelledby={`${name}-label`}>
            <span className="eyebrow">{copy.notes.preview}</span>
            <p className={preview ? undefined : "small"}>{preview ?? missing}</p>
          </div>
        )}
        <label className="staff-tick">
          <input
            type="checkbox"
            name={`${name}Manual`}
            value="yes"
            checked={manual}
            onChange={(e) => {
              // Start from what the form had written, so a small change is a small edit.
              if (e.target.checked && !text.trim() && preview) setText(preview);
              setManual(e.target.checked);
            }}
          />
          <span>
            {copy.notes.manual}
            {manual && <span className="small"> · {copy.notes.manualHelp}</span>}
          </span>
        </label>
        {error && (
          <p className="small gate-error" role="alert">
            {copy.errors[error] ?? error}
          </p>
        )}
      </div>
    );
  };

  return (
    <form className="staff-form" action={submit} noValidate>
      {(hasErrors || state.failed) && (
        <p className="gate-error" role="alert">
          {state.failed ? copy.failed : copy.summary}
        </p>
      )}

      <fieldset className="card">
        <legend>{copy.sections.client}</legend>
        {Field({ name: "clientName" })}
        {Field({ name: "project" })}
        {Field({ name: "viewerEmails", rows: 3 })}
        {Field({ name: "accessDays", type: "number" })}
      </fieldset>

      <fieldset className="card">
        <legend>{copy.sections.figures}</legend>
        <div className="staff-field">
          <label htmlFor="discoveryWeeks">{copy.fields.discoveryWeeks.label}</label>
          <input
            className="gate-input"
            id="discoveryWeeks"
            name="discoveryWeeks"
            type="number"
            inputMode="numeric"
            min={1}
            max={limits.maxWeeks}
            required
            value={weeks}
            onChange={(e) => setWeeks(e.target.value)}
            aria-describedby="discoveryWeeks-help"
            aria-invalid={state.errors.discoveryWeeks ? true : undefined}
          />
          <p className="small" id="discoveryWeeks-help">
            {fill(copy.fields.discoveryWeeks.help, limits)}
          </p>
          {state.errors.discoveryWeeks && (
            <p className="small gate-error" role="alert">
              {copy.errors[state.errors.discoveryWeeks]}
            </p>
          )}
        </div>
        <div className="staff-field">
          <span className="staff-label" id="presets-label">
            {copy.fields.presets.label}
          </span>
          {rows.map((row, i) => (
            <div className="staff-preset" key={i}>
              <select
                className="gate-input"
                name={`presetPick${i}`}
                aria-label={`${copy.fields.presets.pick} ${i + 1}`}
                value={row.pick}
                onChange={(e) => pickRow(i, e.target.value)}
              >
                <option value="">{copy.fields.presets.none}</option>
                {QUOTE_PACKAGES.map((pack) => (
                  <option key={pack.id} value={pack.id}>
                    {fill(copy.fields.presets.option, { label: pack.label, build: rm(pack.build) })}
                  </option>
                ))}
                <option value={CUSTOM_PICK}>{copy.fields.presets.custom}</option>
              </select>
              <input
                className="gate-input"
                name={`presetLabel${i}`}
                placeholder={copy.fields.presets.name}
                aria-label={`${copy.fields.presets.name} ${i + 1}`}
                value={row.label}
                onChange={(e) => setRow(i, { label: e.target.value, pick: row.pick || CUSTOM_PICK })}
                maxLength={40}
              />
              <input
                className="gate-input"
                name={`presetBuild${i}`}
                placeholder={copy.fields.presets.amount}
                aria-label={`${copy.fields.presets.amount} ${i + 1}`}
                value={row.build}
                onChange={(e) => setRow(i, { build: e.target.value, pick: row.pick || CUSTOM_PICK })}
                inputMode="numeric"
              />
            </div>
          ))}
          <p className="small">{fill(copy.fields.presets.help, limits)}</p>
          {state.errors.presets && (
            <p className="small gate-error" role="alert">
              {copy.errors[state.errors.presets]}
            </p>
          )}
        </div>
      </fieldset>

      <fieldset className="card">
        <legend>{copy.sections.notes}</legend>
        {Note({
          name: "capNote",
          preview: capPreview,
          missing: copy.notes.empty,
          manual: capManual,
          setManual: setCapManual,
          text: capText,
          setText: setCapText,
          lines: 3,
        })}
        {Note({
          name: "timelineNote",
          preview: timelinePreview,
          missing: ready ? copy.notes.cannot : copy.notes.empty,
          manual: timelineManual,
          setManual: setTimelineManual,
          text: timelineText,
          setText: setTimelineText,
          lines: 6,
          children: (
            <label className="staff-template">
              <span className="staff-label">{copy.notes.template}</span>
              <select
                className="gate-input"
                name="timelineTemplate"
                value={template}
                onChange={(e) => setTemplate(e.target.value as TimelineTemplate)}
              >
                {TIMELINE_TEMPLATES.map((id) => (
                  <option key={id} value={id}>
                    {copy.notes.templates[id]}
                  </option>
                ))}
              </select>
            </label>
          ),
        })}
      </fieldset>

      <details className="card staff-advanced">
        <summary>{copy.sections.advanced}</summary>
        {Field({ name: "monthlyIncludes", rows: 4, required: false })}
        {Field({ name: "termsAllowances", rows: 2, required: false })}
        {Field({ name: "trainingRows", rows: 6, required: false })}
      </details>

      <button className="gate-button" type="submit" disabled={pending}>
        {pending ? copy.pending : copy.submit}
      </button>
    </form>
  );
}
