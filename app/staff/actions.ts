"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { GateState } from "@/components/quote/gate-state";
import { closeQuote, reopenQuote, type WindowChange } from "@/lib/quote/lifecycle";
import { CURRENT_RULES } from "@/lib/quote/rules";
import { currentStaff, getQuoteDeps, requestMeta, staffEmails } from "@/lib/quote/server";
import { createQuote } from "@/lib/quote/service";
import {
  addViewer,
  parseQuoteForm,
  removeViewer,
  requestStaffCode,
  verifyStaffCode,
  type QuoteFormErrors,
  type ViewerChange,
} from "@/lib/quote/staff";

/**
 * Staff actions. A server action is a public endpoint whatever page renders
 * its form, so each one that reads or changes a quote calls currentStaff()
 * itself and does nothing without a staff session.
 */

export async function staffRequestCodeAction(_prev: GateState, formData: FormData): Promise<GateState> {
  const email = String(formData.get("email") ?? "").trim();
  if (formData.get("restart")) return { step: "email", email: "" };
  const deps = getQuoteDeps();
  if (!deps) return { step: "email", email, error: "unavailable" };

  const result = await requestStaffCode(deps, staffEmails(), { email }, await requestMeta());
  if (result.status === "invalid") return { step: "email", email, error: "email" };
  if (result.status === "limited") return { step: "email", email, error: "limited" };
  after(result.deliver);
  return { step: "code", email, sentAt: Date.now() };
}

export async function staffVerifyCodeAction(_prev: GateState, formData: FormData): Promise<GateState> {
  const email = String(formData.get("email") ?? "");
  const deps = getQuoteDeps();
  if (!deps) return { step: "code", email, error: "unavailable" };

  const result = await verifyStaffCode(
    deps,
    staffEmails(),
    { email, code: formData.get("code") },
    await requestMeta()
  );
  if (result.status === "limited") return { step: "code", email, error: "limited" };
  if (result.status === "invalid") return { step: "code", email, error: "code" };
  redirect("/staff/quotes");
}

export async function signOutAction(): Promise<void> {
  const deps = getQuoteDeps();
  if (deps) {
    const { headers } = await requestMeta();
    await deps.auth.api.signOut({ headers }).catch((error) => console.error("Staff sign-out failed:", error));
  }
  redirect("/staff/quotes");
}

export interface QuoteFormState {
  errors: QuoteFormErrors;
  /** What was typed, so a rejected form comes back filled in. */
  values: Record<string, string>;
  failed?: boolean;
}

export async function createQuoteAction(_prev: QuoteFormState, formData: FormData): Promise<QuoteFormState> {
  const staff = await currentStaff();
  if (!staff) redirect("/staff/quotes");

  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !key.startsWith("$")) values[key] = value;
  }
  const parsed = parseQuoteForm((name) => values[name] ?? "", CURRENT_RULES);
  if (!parsed.ok) return { errors: parsed.errors, values };

  let id: string;
  try {
    const row = await createQuote(staff.deps.db, { ...parsed.value, createdBy: staff.email });
    id = row.id;
  } catch (error) {
    console.error("Quote could not be created:", error);
    return { errors: {}, values, failed: true };
  }
  redirect(`/staff/quotes/${id}`);
}

export async function addViewerAction(
  quoteId: string,
  _prev: ViewerChange | null,
  formData: FormData
): Promise<ViewerChange | null> {
  const staff = await currentStaff();
  if (!staff) redirect("/staff/quotes");
  const result = await addViewer(
    staff.deps.db,
    { quoteId, email: formData.get("email"), by: staff.email },
    staff.meta
  );
  revalidatePath(`/staff/quotes/${quoteId}`);
  return result;
}

export async function removeViewerAction(quoteId: string, formData: FormData): Promise<void> {
  const staff = await currentStaff();
  if (!staff) redirect("/staff/quotes");
  await removeViewer(staff.deps.db, { quoteId, email: formData.get("email"), by: staff.email }, staff.meta);
  revalidatePath(`/staff/quotes/${quoteId}`);
}

export async function reopenQuoteAction(
  quoteId: string,
  _prev: WindowChange | null,
  formData: FormData
): Promise<WindowChange | null> {
  const staff = await currentStaff();
  if (!staff) redirect("/staff/quotes");
  const days = String(formData.get("days") ?? "").trim();
  const result = await reopenQuote(
    staff.deps,
    { quoteId, days: /^\d{1,2}$/.test(days) ? Number(days) : NaN, by: staff.email },
    staff.meta
  );
  revalidatePath(`/staff/quotes/${quoteId}`);
  return result;
}

export async function closeQuoteAction(quoteId: string): Promise<void> {
  const staff = await currentStaff();
  if (!staff) redirect("/staff/quotes");
  await closeQuote(staff.deps.db, { quoteId, by: staff.email }, staff.meta);
  revalidatePath(`/staff/quotes/${quoteId}`);
}
