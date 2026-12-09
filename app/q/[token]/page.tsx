import type { Metadata } from "next";
import { ExpiredScreen } from "@/components/quote/expired-screen";
import { QuoteDocument } from "@/components/quote/quote-document";
import { QuoteGate } from "@/components/quote/quote-gate";
import "@/components/quote/quote.css";
import { quoteGate } from "@/data/quote/gate";
import { getQuoteDeps, requestMeta } from "@/lib/quote/server";
import { getAccess, logEvent, type QuoteAccess } from "@/lib/quote/service";
import { viewerRequests } from "@/lib/quote/lifecycle";
import {
  requestCodeAction,
  requestDiscoveryAction,
  requestMoreTimeAction,
  verifyCodeAction,
} from "./actions";

/**
 * A private quote. Rendered per request and never cached. Until getAccess()
 * says "open", the response is the same sign-in screen for every token, real
 * or not: the title, the metadata and the payload name no client, project or
 * figure.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: quoteGate.metaTitle,
  robots: { index: false, follow: false, nocache: true },
};

export default async function QuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const deps = getQuoteDeps();

  let access: QuoteAccess = { state: "gate" };
  let asked = { extension: false, discovery: false };
  if (deps) {
    const meta = await requestMeta();
    access = await getAccess(deps, { token, headers: meta.headers });
    if (access.state !== "gate") {
      await logEvent(
        deps.db,
        access.state === "open" ? "viewed" : "expired_viewed",
        { quoteId: access.quote.id, email: access.viewerEmail },
        meta
      );
      asked = await viewerRequests(deps.db, access.quote, access.viewerEmail);
    }
  }

  if (access.state === "open") {
    return (
      <QuoteDocument
        quote={access.quote}
        viewerEmail={access.viewerEmail}
        startDiscovery={requestDiscoveryAction.bind(null, token)}
        discoveryAsked={asked.discovery}
      />
    );
  }
  if (access.state === "expired") {
    return (
      <ExpiredScreen
        viewerEmail={access.viewerEmail}
        requestMoreTime={requestMoreTimeAction.bind(null, token)}
        asked={asked.extension}
      />
    );
  }
  return (
    <QuoteGate
      requestCode={requestCodeAction.bind(null, token)}
      verifyCode={verifyCodeAction.bind(null, token)}
    />
  );
}
