"use client";

import { useEffect, useRef, useState } from "react";

interface Props {
  /** Two short lines repeated across the screen: the viewer, and the quote ID. */
  lines: string[];
  toast: string;
  consoleTitle: string;
  consoleLines: string[];
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** How strongly the watermark shows over the page. Readable on a phone, quiet behind the figures. */
const WATERMARK_OPACITY = 0.14;

/**
 * The watermark is one small SVG tile, repeated across the whole screen. The
 * tile holds two rows of the mark, the second shifted half a tile sideways,
 * and is cut close to the text, so even a 390px-wide phone always has the
 * viewer and the quote ID on screen.
 */
function watermark(lines: string[]) {
  const span = Math.max(...lines.map((l) => l.length)) * 7.6;
  // The text is turned 24 degrees: cos 24 = 0.914, sin 24 = 0.407.
  const w = Math.round(span * 0.914 + 24);
  const row = Math.round(span * 0.407 + 44);
  const h = row * 2;
  const mark = (cx: number, cy: number) =>
    `<g transform="rotate(-24 ${cx} ${cy})">` +
    lines
      .map(
        (line, i) =>
          `<text x="${cx}" y="${cy - 4 + i * 20}" textLength="${Math.round(line.length * 7.6)}">${esc(line)}</text>`
      )
      .join("") +
    "</g>";
  // The shifted row is drawn at both edges so its halves meet across tiles.
  const marks = mark(w / 2, row / 2) + mark(0, row * 1.5) + mark(w, row * 1.5);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
    `<g fill="#fff" fill-opacity="${WATERMARK_OPACITY}" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" text-anchor="middle">${marks}</g></svg>`;
  return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
}

function inField(target: EventTarget | null) {
  let node = target as Node | null;
  if (node && node.nodeType !== 1) node = node.parentElement;
  return !!(node && (node as Element).closest?.("input, textarea"));
}

/**
 * Copy protection, ported from the reference: marks every screen with who is
 * looking and the quote ID, switches off selecting, copying and printing, and
 * leaves a notice in the console. It deters and attributes; it cannot stop a
 * photograph of the screen, which is what the watermark is for.
 */
export function CopyProtection({ lines, toast, consoleTitle, consoleLines }: Props) {
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const say = () => {
      setShown(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setShown(false), 3200);
    };
    const block = (e: Event) => {
      if (inField(e.target)) return;
      e.preventDefault();
      if (e.type === "copy" || e.type === "cut" || e.type === "contextmenu") say();
    };
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = (e.key || "").toLowerCase();
      if (["s", "p", "u"].includes(key) || (["c", "x", "a"].includes(key) && !inField(e.target))) {
        e.preventDefault();
        say();
      }
    };
    const types = ["copy", "cut", "contextmenu", "selectstart", "dragstart"];
    types.forEach((type) => document.addEventListener(type, block));
    document.addEventListener("keydown", keys);
    return () => {
      types.forEach((type) => document.removeEventListener(type, block));
      document.removeEventListener("keydown", keys);
      clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    console.log(
      `%c${consoleTitle}`,
      "padding:6px 10px;border-radius:4px;background:#060226;color:#ffc857;font:700 16px/1.4 system-ui,sans-serif"
    );
    console.log(`%c${consoleLines.join("\n")}`, "font:13px/1.6 system-ui,sans-serif");
  }, [consoleTitle, consoleLines]);

  return (
    <>
      <div className="wm" id="wm" aria-hidden="true" style={{ backgroundImage: watermark(lines) }} />
      <p className={shown ? "toast on" : "toast"} id="toast" role="status">
        {shown ? toast : ""}
      </p>
    </>
  );
}
