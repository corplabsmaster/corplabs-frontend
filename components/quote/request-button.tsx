"use client";

import { useState, useTransition } from "react";
import type { RequestCopy } from "@/data/quote/gate";
import type { ViewerRequestResult } from "@/lib/quote/lifecycle";

/**
 * A button that tells staff something ("Request more time", "Start
 * discovery"). Once the request has gone, the button gives way to a sentence;
 * `asked` shows that sentence from the start when the viewer asked earlier.
 */
export function RequestButton({
  action,
  copy,
  asked,
}: {
  action: () => Promise<ViewerRequestResult>;
  copy: RequestCopy;
  asked: boolean;
}) {
  const [result, setResult] = useState<ViewerRequestResult | null>(asked ? "already" : null);
  const [pending, start] = useTransition();
  const done = result === "sent" || result === "already";

  return (
    <div className="request">
      {!done && (
        <button
          className="gate-button"
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              try {
                setResult(await action());
              } catch {
                setResult("failed");
              }
            })
          }
        >
          {pending ? copy.pending : copy.label}
        </button>
      )}
      {result && (
        <p className={done ? "small gate-notice" : "small gate-error"} role="status">
          {copy[result]}
        </p>
      )}
    </div>
  );
}
