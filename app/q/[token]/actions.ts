"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import type { GateState } from "@/components/quote/gate-state";
import { requestDiscovery, requestMoreTime, type ViewerRequestResult } from "@/lib/quote/lifecycle";
import { getQuoteDeps, notifyEmails, requestMeta, staffUrlFor } from "@/lib/quote/server";
import { isQuoteToken, requestCode, verifyCode } from "@/lib/quote/service";

/**
 * Sign-in actions for a quote. `token` is bound by the page; everything else
 * arrives from the form and is treated as untrusted.
 */

export async function requestCodeAction(
  token: string,
  _prev: GateState,
  formData: FormData
): Promise<GateState> {
  const email = String(formData.get("email") ?? "").trim();
  if (formData.get("restart")) return { step: "email", email: "" };

  const deps = getQuoteDeps();
  if (!deps) return { step: "email", email, error: "unavailable" };
  const meta = await requestMeta();

  const result = await requestCode(deps, { token, email }, meta);
  if (result.status === "invalid") return { step: "email", email, error: "email" };
  if (result.status === "limited") return { step: "email", email, error: "limited" };

  // Looking the email up and sending happen after the response has gone, so a
  // listed and an unlisted address get the same answer in the same time.
  after(result.deliver);
  return { step: "code", email, sentAt: Date.now() };
}

export async function verifyCodeAction(
  token: string,
  _prev: GateState,
  formData: FormData
): Promise<GateState> {
  const email = String(formData.get("email") ?? "");
  const deps = getQuoteDeps();
  if (!deps) return { step: "code", email, error: "unavailable" };
  const meta = await requestMeta();

  const result = await verifyCode(
    deps,
    { token, email, code: formData.get("code"), consent: formData.get("consent") === "yes" },
    meta
  );
  if (result.status === "consent") return { step: "code", email, error: "consent" };
  if (result.status === "limited") return { step: "code", email, error: "limited" };
  if (result.status === "invalid") return { step: "code", email, error: "code" };

  // The session cookie is set; render the page again, now past the gate.
  redirect(isQuoteToken(token) ? `/q/${token}` : "/");
}

/**
 * The two buttons a signed-in viewer can press. Both go through getAccess()
 * inside the service call, so a stranger posting to these gets "gate".
 */
async function viewerRequest(
  token: string,
  run: typeof requestMoreTime
): Promise<ViewerRequestResult> {
  const deps = getQuoteDeps();
  if (!deps) return "failed";
  const meta = await requestMeta();
  return run(
    deps,
    { token, headers: meta.headers, notify: notifyEmails(), staffUrl: staffUrlFor(meta.headers) },
    meta
  );
}

export async function requestMoreTimeAction(token: string): Promise<ViewerRequestResult> {
  return viewerRequest(token, requestMoreTime);
}

export async function requestDiscoveryAction(token: string): Promise<ViewerRequestResult> {
  return viewerRequest(token, requestDiscovery);
}
