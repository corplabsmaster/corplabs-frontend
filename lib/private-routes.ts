/**
 * Routes that are not part of the public site: a client's quote (/q/<token>)
 * and the staff pages. They load no analytics, no chat widget and no marketing
 * header or footer. The quote address is a secret, and Google Analytics would
 * record it as the page location.
 */
export const PRIVATE_ROUTE_PREFIXES = ["/q/", "/staff"];

export function isPrivateRoute(pathname: string | null | undefined): boolean {
  return !!pathname && PRIVATE_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}
