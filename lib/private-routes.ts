/**
 * Routes that are not part of the public site: a client's quote (/q/<token>)
 * and the staff pages. They load no analytics, no chat widget and no marketing
 * header or footer. The quote address is a secret, and Google Analytics would
 * record it as the page location.
 */
export function isPrivateRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname.startsWith("/q/") || pathname === "/staff" || pathname.startsWith("/staff/");
}
