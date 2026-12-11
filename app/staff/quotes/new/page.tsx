import { createQuoteAction } from "@/app/staff/actions";
import { QuoteForm } from "@/components/quote/staff/quote-form";
import { StaffShell, StaffSignIn } from "@/components/quote/staff/staff-shell";
import { DEFAULT_PICKS, DEFAULT_TIMELINE_TEMPLATE, QUOTE_PACKAGES } from "@/data/quote/packages";
import { staffCopy as copy } from "@/data/quote/staff";
import { num, rm } from "@/lib/quote/format";
import { CURRENT_RULES } from "@/lib/quote/rules";
import { currentStaff } from "@/lib/quote/server";
import { FORM_PRESETS } from "@/lib/quote/staff";

export const dynamic = "force-dynamic";

export default async function NewQuotePage() {
  const staff = await currentStaff();
  if (!staff) return <StaffSignIn />;
  const rules = CURRENT_RULES;

  // A new form starts with the standard packages picked.
  const defaults: Record<string, string> = {
    accessDays: "3",
    discoveryWeeks: "3",
    timelineTemplate: DEFAULT_TIMELINE_TEMPLATE,
  };
  DEFAULT_PICKS.forEach((id, i) => {
    const pack = QUOTE_PACKAGES.find((p) => p.id === id);
    if (!pack) return;
    defaults[`presetPick${i}`] = pack.id;
    defaults[`presetLabel${i}`] = pack.label;
    defaults[`presetBuild${i}`] = num(pack.build);
  });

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
        rules={rules}
        defaults={defaults}
      />
    </StaffShell>
  );
}
