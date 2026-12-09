"use client";

import { GoogleAnalytics } from "@next/third-parties/google";
import { usePathname } from "next/navigation";
import { isPrivateRoute } from "@/lib/private-routes";

/**
 * Google Analytics for the public site only. On a private route the script is
 * never added, so the quote's secret address is never sent as a page view.
 */
export function Analytics({ gaId }: { gaId: string }) {
  const pathname = usePathname();
  if (isPrivateRoute(pathname)) return null;
  return <GoogleAnalytics gaId={gaId} />;
}
