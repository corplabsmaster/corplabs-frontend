import { quoteGate as copy } from "@/data/quote/gate";
import { fill } from "@/lib/quote/format";

/**
 * Shown to a signed-in viewer once the access window has closed. Carries no
 * figures and nothing from the quote but the viewer's own email.
 */
export function ExpiredScreen({ viewerEmail }: { viewerEmail: string }) {
  return (
    <div className="quote gate">
      <header className="wrap top">
        <div className="brand">
          <img src="/logo-neg.png" alt="" width={40} height={40} />
          {copy.brand}
        </div>
        <div className="refs">
          <p className="ref" role="note">
            {copy.expired.pill}
          </p>
        </div>
      </header>
      <main className="wrap gate-main">
        <div className="card gate-card">
          <h1>{copy.expired.title}</h1>
          <p className="lead">{copy.expired.lead}</p>
          <p className="small gate-help">{fill(copy.expired.signedInAs, { email: viewerEmail })}</p>
        </div>
      </main>
    </div>
  );
}
