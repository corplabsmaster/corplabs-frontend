import { StaffShell, StaffSignIn, staffDate } from "@/components/quote/staff/staff-shell";
import { staffCopy as copy } from "@/data/quote/staff";
import { fill } from "@/lib/quote/format";
import { currentStaff } from "@/lib/quote/server";
import { listQuotes, quoteStatus } from "@/lib/quote/staff";

export const dynamic = "force-dynamic";

export default async function QuotesPage() {
  const staff = await currentStaff();
  if (!staff) return <StaffSignIn />;
  const rows = await listQuotes(staff.deps.db);

  return (
    <StaffShell email={staff.email}>
      <h1>{copy.list.title}</h1>
      <p className="sec-lead">{copy.list.lead}</p>
      <p className="staff-actions">
        <a className="gate-button" href="/staff/quotes/new">
          {copy.nav.create}
        </a>
      </p>
      {rows.length === 0 ? (
        <p className="card">{copy.list.empty}</p>
      ) : (
        <div className="card scroll">
          <table>
            <thead>
              <tr>
                {copy.list.cols.map((col) => (
                  <th key={col} scope="col" className="eyebrow">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ quote, viewers }) => {
                const status = quoteStatus(quote);
                return (
                  <tr key={quote.id}>
                    <th scope="row">
                      <a href={`/staff/quotes/${quote.id}`}>{quote.publicId}</a>
                    </th>
                    <td>{quote.clientName}</td>
                    <td>{quote.project}</td>
                    <td>{viewers ?? 0}</td>
                    <td>{staffDate(quote.createdAt)}</td>
                    <td>
                      {fill(copy.status[status], {
                        date: quote.expiresAt ? staffDate(quote.expiresAt, true) : "",
                      })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </StaffShell>
  );
}
