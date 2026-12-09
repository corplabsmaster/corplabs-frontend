import { Fragment } from "react";
import { fill } from "@/lib/quote/format";

type Ctx = Record<string, string | number>;

const PARTS = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|\{[\w.]+\|fig\})/g;

/**
 * Renders one string of quote copy: `{name}` placeholders, `{name|fig}`
 * figures, `**emphasis**` and `[links](url)`. The template is split before any
 * value is filled in, so a client name or note can never be read as markup.
 * No "use client": the server-rendered sections and the calculator share it.
 */
export function Rich({ text, ctx }: { text: string; ctx: Ctx }) {
  return (
    <>
      {text.split(PARTS).map((part, i) => {
        if (part.startsWith("**")) return <b key={i}>{fill(part.slice(2, -2), ctx)}</b>;
        const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
        if (link) {
          return (
            // A plain anchor, not next/link: leaving the quote is a full page load.
            <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer">
              {fill(link[1], ctx)}
            </a>
          );
        }
        const fig = /^\{([\w.]+)\|fig\}$/.exec(part);
        if (fig) {
          return (
            <span key={i} className="fig">
              {fill(`{${fig[1]}}`, ctx)}
            </span>
          );
        }
        return <Fragment key={i}>{fill(part, ctx)}</Fragment>;
      })}
    </>
  );
}
