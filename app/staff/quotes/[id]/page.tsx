import { notFound } from "next/navigation";
import { addViewerAction, removeViewerAction } from "@/app/staff/actions";
import { StaffShell, StaffSignIn, staffDate } from "@/components/quote/staff/staff-shell";
import { AddViewerForm, QuoteLink } from "@/components/quote/staff/viewer-tools";
import { staffCopy } from "@/data/quote/staff";
import { discoveryFor } from "@/lib/quote/calc";
import { fill, lengthText, rm } from "@/lib/quote/format";
import { currentStaff } from "@/lib/quote/server";
import { getQuoteDetail, quoteStatus } from "@/lib/quote/staff";

export const dynamic = "force-dynamic";

const copy = staffCopy.detail;

export default async function QuoteDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await currentStaff();
  if (!staff) return <StaffSignIn />;
  const { id } = await params;
  const detail = await getQuoteDetail(staff.deps.db, id);
  if (!detail) notFound();
  const { quote, viewers, events } = detail;

  const status = quoteStatus(quote);
  const discovery = discoveryFor(quote.rulesSnapshot, quote.discoveryWeeks);
  const custom = Object.keys(quote.copyOverrides ?? {});
  const eventDetail = (meta: Record<string, unknown> | null) => {
    if (!meta) return "";
    const parts: string[] = [];
    if (meta.listed === false) parts.push(copy.log.notListed);
    if (typeof meta.reason === "string") parts.push(meta.reason);
    if (typeof meta.by === "string") parts.push(fill(copy.log.by, { by: meta.by }));
    if (typeof meta.error === "string") parts.push(meta.error);
    return parts.join(" · ");
  };

  return (
    <StaffShell email={staff.email}>
      <p className="small">
        <a href="/staff/quotes">{copy.back}</a>
      </p>
      <h1>
        {quote.clientName} · {quote.project}
      </h1>
      <p className="sec-lead">
        <span className="fig">{quote.publicId}</span> ·{" "}
        {fill(staffCopy.status[status], { date: quote.expiresAt ? staffDate(quote.expiresAt, true) : "" })}
      </p>
      <p className="small">
        {fill(copy.created, {
          date: staffDate(quote.createdAt, true),
          by: quote.createdBy,
          version: quote.rulesVersion,
        })}
      </p>

      <section className="card staff-section" aria-labelledby="link-h">
        <h2 id="link-h">{copy.link.title}</h2>
        <p className="small">{copy.link.lead}</p>
        <QuoteLink path={`/q/${quote.token}`} />
      </section>

      <section className="card staff-section" aria-labelledby="viewers-h">
        <h2 id="viewers-h">{copy.viewers.title}</h2>
        <p className="small">{copy.viewers.lead}</p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {copy.viewers.cols.map((col, i) => (
                  <th key={i} scope="col" className="eyebrow">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {viewers.map((viewer) => (
                <tr key={viewer.id} className={viewer.removedAt ? "staff-removed" : undefined}>
                  <th scope="row">{viewer.email}</th>
                  <td>{staffDate(viewer.addedAt)}</td>
                  <td>{viewer.consentedAt ? staffDate(viewer.consentedAt, true) : copy.viewers.notYet}</td>
                  <td>
                    {viewer.removedAt ? (
                      fill(copy.viewers.removed, { date: staffDate(viewer.removedAt) })
                    ) : (
                      <form action={removeViewerAction.bind(null, quote.id)}>
                        <input type="hidden" name="email" value={viewer.email} />
                        <button className="gate-link" type="submit">
                          {copy.viewers.remove}
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <AddViewerForm action={addViewerAction.bind(null, quote.id)} />
      </section>

      <section className="card staff-section" aria-labelledby="summary-h">
        <h2 id="summary-h">{copy.summary.title}</h2>
        <dl className="staff-dl">
          <dt>{copy.summary.discovery}</dt>
          <dd>
            {lengthText(quote.discoveryWeeks)} · {rm(discovery.fee)}
          </dd>
          <dt>{copy.summary.presets}</dt>
          <dd>{quote.presets.map((p) => `${p.label} ${rm(p.build)}`).join(" · ")}</dd>
          <dt>{copy.summary.access}</dt>
          <dd>{fill(copy.summary.accessDays, { days: quote.accessDays })}</dd>
          <dt>{copy.summary.capNote}</dt>
          <dd>{quote.capNote}</dd>
          <dt>{copy.summary.timelineNote}</dt>
          <dd>{quote.timelineNote}</dd>
          <dt>{copy.summary.custom}</dt>
          <dd>
            {custom.length === 0
              ? copy.summary.customNone
              : fill(copy.summary.customSome, { fields: custom.join(", ") })}
          </dd>
        </dl>
      </section>

      <section className="card staff-section" aria-labelledby="log-h">
        <h2 id="log-h">{copy.log.title}</h2>
        <p className="small">{copy.log.lead}</p>
        {events.length === 0 ? (
          <p className="small">{copy.log.empty}</p>
        ) : (
          <div className="scroll">
            <table className="staff-log">
              <thead>
                <tr>
                  {copy.log.cols.map((col) => (
                    <th key={col} scope="col" className="eyebrow">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <th scope="row">{staffDate(event.createdAt, true)}</th>
                    <td>{copy.log.events[event.type] ?? event.type}</td>
                    <td>{event.email}</td>
                    <td>{eventDetail(event.meta)}</td>
                    <td>{event.ip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </StaffShell>
  );
}
