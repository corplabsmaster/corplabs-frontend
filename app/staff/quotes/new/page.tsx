import { createQuoteAction } from "@/app/staff/actions";
import { QuoteForm } from "@/components/quote/staff/quote-form";
import { StaffShell, StaffSignIn } from "@/components/quote/staff/staff-shell";
import { staffCopy as copy } from "@/data/quote/staff";
import { rm } from "@/lib/quote/format";
import { CURRENT_RULES } from "@/lib/quote/rules";
import { currentStaff } from "@/lib/quote/server";
import { FORM_PRESETS } from "@/lib/quote/staff";

export const dynamic = "force-dynamic";

export default async function NewQuotePage() {
  const staff = await currentStaff();
  if (!staff) return <StaffSignIn />;
  const rules = CURRENT_RULES;

  return (
    <StaffShell email={staff.email}>
      <p className="small">
        <a href="/staff/quotes">{copy.detail.back}</a>
      </p>
      <h1>{copy.form.title}</h1>
      <p className="sec-lead">{copy.form.lead}</p>
      <QuoteForm
        action={createQuoteAction}
        limits={{
          maxWeeks: rules.discovery.maxWeeks,
          minBuild: rm(rules.minBuild),
          maxBuild: rm(rules.maxBuild),
        }}
        presetRows={FORM_PRESETS}
        defaults={{ accessDays: "3", discoveryWeeks: "3" }}
      />
    </StaffShell>
  );
}
