import type { Metadata } from "next";
import "@/components/quote/quote.css";
import { staffCopy } from "@/data/quote/staff";

/**
 * Staff pages. The layout only sets metadata and styles: it does NOT check the
 * session, because a layout is not re-rendered on every navigation. Each page
 * and each action calls currentStaff() itself.
 */
export const metadata: Metadata = {
  title: staffCopy.metaTitle,
  robots: { index: false, follow: false, nocache: true },
};

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return children;
}
