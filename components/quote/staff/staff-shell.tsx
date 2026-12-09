import { signOutAction, staffRequestCodeAction, staffVerifyCodeAction } from "@/app/staff/actions";
import { staffCopy as copy } from "@/data/quote/staff";
import { fill } from "@/lib/quote/format";
import { QuoteGate } from "../quote-gate";

/** The sign-in screen every staff page shows to anyone who is not staff. */
export function StaffSignIn() {
  return (
    <QuoteGate variant="staff" requestCode={staffRequestCodeAction} verifyCode={staffVerifyCodeAction} />
  );
}

/** Header and frame shared by the staff pages. Rendered only after currentStaff(). */
export function StaffShell({ email, children }: { email: string; children: React.ReactNode }) {
  return (
    <div className="quote staff">
      <header className="wrap top">
        <div className="brand">
          <img src="/logo-neg.png" alt="" width={40} height={40} />
          {copy.brand}
          <span className="ref">{copy.pill}</span>
        </div>
        <nav className="staff-nav" aria-label={copy.pill}>
          <a href="/staff/quotes">{copy.nav.quotes}</a>
          <a href="/staff/quotes/new">{copy.nav.create}</a>
          <span className="small">{fill(copy.signedInAs, { email })}</span>
          <form action={signOutAction}>
            <button className="gate-link" type="submit">
              {copy.signOut}
            </button>
          </form>
        </nav>
      </header>
      <main className="wrap staff-main">{children}</main>
    </div>
  );
}

/** Dates on the staff pages, by the clock in Kuala Lumpur. */
export function staffDate(date: Date, withTime = false): string {
  return new Intl.DateTimeFormat("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false } : {}),
  }).format(date);
}
