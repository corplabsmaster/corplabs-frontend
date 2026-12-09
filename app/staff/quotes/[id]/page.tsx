import { notFound } from "next/navigation";
import {
  addViewerAction,
  closeQuoteAction,
  removeViewerAction,
  reopenQuoteAction,
} from "@/app/staff/actions";
import { StaffShell, StaffSignIn, staffDate } from "@/components/quote/staff/staff-shell";
import { AddViewerForm, QuoteLink, ReopenForm } from "@/components/quote/staff/viewer-tools";
import { staffCopy } from "@/data/quote/staff";
import { discoveryFor } from "@/lib/quote/calc";
import { fill, lengthText, listText, rm } from "@/lib/quote/format";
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
    if (typeof meta.days === "number") parts.push(fill(copy.log.days, { days: meta.days }));
    if (meta.notified === false) parts.push(copy.log.notNotified);
    if (Array.isArray(meta.told) && meta.told.length > 0) {
      parts.push(fill(copy.log.told, { emails: listText(meta.told.map(String)) }));
    }
    if (typeof meta.error === "string") parts.push(meta.error);
    return parts.join(" · ");
  };

  // Requests staff have not answered: more time asked since the window last
  // closed, and anyone who has asked to start discovery. Events are newest first.
  const since = (type: string, from: Date | null) => {
    const rows = events.filter((e) => e.type === type && (!from || e.createdAt >= from));
    if (rows.length === 0) return null;
    const emails = [...new Set(rows.map((e) => e.email ?? ""))].filter(Boolean);
    return { emails: listText(emails), date: staffDate(rows[0].createdAt, true) };
  };
  const askedTime = status === "expired" ? since("extension_requested", quote.expiresAt) : null;
  const askedDiscovery = since("discovery_requested", null);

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

      <section className="card staff-section" aria-labelledby="window-h">
        <h2 id="window-h">{copy.window.title}</h2>
        <p className="small">
          {fill(copy.window[status], {
            days: quote.accessDays,
            date: quote.expiresAt ? staffDate(quote.expiresAt, true) : "",
          })}
        </p>
        {askedTime && <p className="small staff-flag">{fill(copy.window.asked, askedTime)}</p>}
        {askedDiscovery && <p className="small staff-flag">{fill(copy.window.discovery, askedDiscovery)}</p>}
        {status !== "unopened" && (
          <div className="staff-window">
            <ReopenForm
              action={reopenQuoteAction.bind(null, quote.id)}
              days={quote.accessDays}
              label={status === "expired" ? copy.window.reopen : copy.window.extend}
            />
            {status === "open" && (
              <form action={closeQuoteAction.bind(null, quote.id)}>
                <button className="gate-link" type="submit">
                  {copy.window.close}
                </button>
              </form>
            )}
          </div>
        )}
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
