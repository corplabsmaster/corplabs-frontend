"use client";

import { useActionState } from "react";
import type { QuoteFormState } from "@/app/staff/actions";
import { staffCopy } from "@/data/quote/staff";
import { fill } from "@/lib/quote/format";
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
}

/** The staff form that creates a quote. Validation is on the server; this shows its answer. */
export function QuoteForm({ action, limits, defaults, presetRows }: Props) {
  const [state, submit, pending] = useActionState(action, { errors: {}, values: defaults });
  const v = (name: string) => state.values[name] ?? "";
  const hasErrors = Object.keys(state.errors).length > 0;

  const Field = ({
    name,
    rows,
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
        {rows ? <textarea {...common} rows={rows} /> : <input {...common} type={type} inputMode={type === "number" ? "numeric" : undefined} />}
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
        {Field({ name: "discoveryWeeks", type: "number" })}
        <div className="staff-field">
          <span className="staff-label" id="presets-label">
            {copy.fields.presets.label}
          </span>
          {Array.from({ length: presetRows }, (_, i) => (
            <div className="staff-preset" key={i}>
              <input
                className="gate-input"
                name={`presetLabel${i}`}
                placeholder={copy.fields.presets.name}
                aria-label={`${copy.fields.presets.name} ${i + 1}`}
                defaultValue={v(`presetLabel${i}`)}
                maxLength={40}
              />
              <input
                className="gate-input"
                name={`presetBuild${i}`}
                placeholder={copy.fields.presets.amount}
                aria-label={`${copy.fields.presets.amount} ${i + 1}`}
                defaultValue={v(`presetBuild${i}`)}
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
        {Field({ name: "capNote", rows: 3 })}
        {Field({ name: "timelineNote", rows: 5 })}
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
