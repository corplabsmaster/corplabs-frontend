"use client";

import { useActionState } from "react";
import { quoteGate, staffGate, type GateCopy } from "@/data/quote/gate";
import { fill } from "@/lib/quote/format";
import { GATE_START, type GateState } from "./gate-state";

type Action = (state: GateState, formData: FormData) => Promise<GateState>;

interface Props {
  /** "viewer" asks for the confidentiality tick; "staff" does not. */
  variant?: "viewer" | "staff";
  requestCode: Action;
  verifyCode: Action;
}

/**
 * Sign-in for a quote: email, then a one-time code with the confidentiality
 * tick. It knows nothing about the quote — it is rendered identically for a
 * real link and a mistyped one — and the server actions do every check.
 */
export function QuoteGate({ variant = "viewer", requestCode, verifyCode }: Props) {
  const copy: GateCopy = variant === "staff" ? staffGate : quoteGate;
  const [sent, request, requesting] = useActionState(requestCode, GATE_START);
  const onCode = sent.step === "code";

  return (
    <div className="quote gate">
      <header className="wrap top">
        <div className="brand">
          <img src="/logo-neg.png" alt="" width={40} height={40} />
          {copy.brand}
        </div>
        <div className="refs">
          <p className="ref" role="note">
            {copy.pill}
          </p>
        </div>
      </header>
      <main className="wrap gate-main">
        <div className="card gate-card">
          <h1>{copy.title}</h1>
          <p className="lead">{copy.lead}</p>

          {!onCode ? (
            <form className="gate-form" action={request}>
              <label className="eyebrow">
                {copy.email.label}
                <input
                  className="gate-input"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={copy.email.placeholder}
                  defaultValue={sent.email}
                />
              </label>
              {sent.error && (
                <p className="small gate-error" role="alert">
                  {copy.errors[sent.error]}
                </p>
              )}
              <button className="gate-button" type="submit" disabled={requesting}>
                {requesting ? copy.email.pending : copy.email.submit}
              </button>
            </form>
          ) : (
            <>
              {/* Keyed by the request, so a new code starts with a clean form. */}
              <CodeStep key={sent.sentAt} copy={copy} email={sent.email} verifyCode={verifyCode} />
              <form className="gate-form gate-links" action={request}>
                <input type="hidden" name="email" value={sent.email} />
                <button className="gate-link" type="submit" disabled={requesting}>
                  {copy.code.resend}
                </button>
                <button className="gate-link" type="submit" name="restart" value="yes">
                  {copy.code.change}
                </button>
              </form>
            </>
          )}
          <p className="small gate-help">{copy.help}</p>
        </div>
      </main>
    </div>
  );
}

function CodeStep({ copy, email, verifyCode }: { copy: GateCopy; email: string; verifyCode: Action }) {
  const [checked, verify, verifying] = useActionState(verifyCode, GATE_START);
  return (
    <form className="gate-form" action={verify}>
      <p className="small gate-notice" role="status">
        {fill(copy.sent, { email })}
      </p>
      <input type="hidden" name="email" value={email} />
      <label className="eyebrow">
        {copy.code.label}
        <input
          className="gate-input code"
          name="code"
          type="text"
          inputMode="numeric"
          pattern="[0-9 ]*"
          maxLength={7}
          required
          autoComplete="one-time-code"
          autoFocus
        />
      </label>
      {copy.consent && (
        <label className="gate-consent">
          <input type="checkbox" name="consent" value="yes" />
          <span>{copy.consent}</span>
        </label>
      )}
      {checked.error && (
        <p className="small gate-error" role="alert">
          {copy.errors[checked.error]}
        </p>
      )}
      <button className="gate-button" type="submit" disabled={verifying}>
        {verifying ? copy.code.pending : copy.code.submit}
      </button>
    </form>
  );
}
