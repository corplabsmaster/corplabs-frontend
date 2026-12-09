"use client";

import { useActionState, useState } from "react";
import { staffCopy } from "@/data/quote/staff";
import type { ViewerChange } from "@/lib/quote/staff";

const copy = staffCopy.detail;

/** The quote's address, built from wherever the staff page itself is open. */
export function QuoteLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  const [origin] = useState(() => (typeof window === "undefined" ? "" : window.location.origin));
  const url = origin + path;
  return (
    <div className="staff-link">
      <input className="gate-input" readOnly value={url} aria-label={copy.link.title} suppressHydrationWarning />
      <button
        className="gate-button"
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(window.location.origin + path);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? copy.link.copied : copy.link.copy}
      </button>
    </div>
  );
}

type AddAction = (state: ViewerChange | null, formData: FormData) => Promise<ViewerChange | null>;

export function AddViewerForm({ action }: { action: AddAction }) {
  const [result, submit, pending] = useActionState(action, null);
  const message = result ? copy.viewers.results[result] : "";
  return (
    <form className="staff-add" action={submit}>
      <label htmlFor="add-viewer">{copy.viewers.add.label}</label>
      <div className="staff-link">
        <input
          className="gate-input"
          id="add-viewer"
          name="email"
          type="email"
          required
          placeholder={copy.viewers.add.placeholder}
        />
        <button className="gate-button" type="submit" disabled={pending}>
          {pending ? copy.viewers.add.pending : copy.viewers.add.submit}
        </button>
      </div>
      {message && (
        <p className="small gate-error" role="alert">
          {message}
        </p>
      )}
    </form>
  );
}
