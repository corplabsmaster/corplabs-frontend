import type { quoteGate } from "@/data/quote/gate";

/** What the sign-in form shows next. Returned by the actions in app/q/[token]/actions.ts. */
export interface GateState {
  step: "email" | "code";
  email: string;
  /** When the latest code was asked for; a new value resets the code form. */
  sentAt?: number;
  error?: keyof typeof quoteGate.errors;
}

export const GATE_START: GateState = { step: "email", email: "" };
