import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { isPrivateRoute } from "@/lib/private-routes";
import nextConfig from "@/next.config";

/** The quote and staff pages must stay out of search engines and analytics. */
describe("private routes", () => {
  it("covers the quote and staff pages and nothing public", () => {
    for (const path of ["/q/abc", "/staff", "/staff/quotes", "/staff/quotes/new"]) {
      expect(isPrivateRoute(path)).toBe(true);
    }
    for (const path of ["/", "/corpcode", "/quote", "/staffing", "/blog/staff", null]) {
      expect(isPrivateRoute(path)).toBe(false);
    }
  });

  it("robots.txt disallows them", () => {
    const rules = robots().rules;
    const disallow = (Array.isArray(rules) ? rules[0] : rules).disallow;
    expect(disallow).toEqual(expect.arrayContaining(["/q/", "/staff"]));
  });

  it("the sitemap lists neither", async () => {
    const urls = (await sitemap()).map((entry) => new URL(entry.url).pathname);
    expect(urls.length).toBeGreaterThan(5);
    expect(urls.filter((path) => path.startsWith("/q/") || path.startsWith("/staff"))).toEqual([]);
  });

  it("both get the no-store, noindex, no-referrer and no-framing headers", async () => {
    const rules = await nextConfig.headers!();
    for (const source of ["/q/:path*", "/staff/:path*"]) {
      const rule = rules.find((r) => r.source === source);
      const headers = Object.fromEntries(rule!.headers.map((h) => [h.key, h.value]));
      expect(headers["Cache-Control"]).toBe("private, no-store");
      expect(headers["X-Robots-Tag"]).toContain("noindex");
      expect(headers["Referrer-Policy"]).toBe("no-referrer");
      expect(headers["X-Frame-Options"]).toBe("DENY");
      expect(headers["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    }
  });
});
