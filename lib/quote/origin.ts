/**
 * Where this deployment lives, from configuration only. Never from the Host
 * or X-Forwarded-* headers: a caller can set those, and the address goes into
 * emails to staff.
 */
export function siteOrigin(env: NodeJS.ProcessEnv = process.env): string {
  if (env.BETTER_AUTH_URL) return env.BETTER_AUTH_URL.replace(/\/+$/, "");
  const host =
    env.VERCEL_ENV === "production"
      ? env.VERCEL_PROJECT_PRODUCTION_URL
      : (env.VERCEL_BRANCH_URL ?? env.VERCEL_URL);
  return host ? `https://${host}` : "http://localhost:3000";
}
