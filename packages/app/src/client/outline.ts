import { useEffect, useState } from "react";

import { activeOutlineId, type OutlineEntry } from "./outline-derive.ts";

// The derivation lives beside this file, React-free; existing callers keep
// importing these names from here.
export { activeOutlineId, outlineOf } from "./outline-derive.ts";
export type { OutlineEntry, OutlinePosition } from "./outline-derive.ts";

/** How far below the toolbar's bottom edge a heading counts as read. */
const READING_LINE = 24;

const headingTop = (id: string): number =>
  document.getElementById(id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY;

/**
 * The active row, measured against the live layout. One rAF coalesces a burst
 * of scroll events; a resize re-measures because the frame width can change.
 */
export const useOutlineActive = (entries: readonly OutlineEntry[]): string | null => {
  const [active, setActive] = useState<string | null>(entries[0]?.id ?? null);

  useEffect(() => {
    if (entries.length === 0) {
      setActive(null);
      return () => undefined;
    }

    let frame = 0;

    const measure = (): void => {
      frame = 0;
      const toolbar = document.querySelector(".mdv-toolbar");
      const line = (toolbar?.getBoundingClientRect().bottom ?? 0) + READING_LINE;
      const positions = entries.map((entry) => ({ id: entry.id, top: headingTop(entry.id) }));
      setActive(activeOutlineId(positions, line));
    };

    const schedule = (): void => {
      if (frame !== 0) return;
      frame = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);

    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, [entries]);

  return active;
};

/**
 * Scroll the heading under the sticky toolbar and record the target in the URL.
 * The heading's `scroll-margin-block-start` is what keeps it clear of the bar.
 * A rail click is the only caller, so `window` is always there.
 */
export const scrollToHeading = (id: string, smooth: boolean): void => {
  const target = document.getElementById(id);
  if (target === null) return;

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: smooth && !reduced ? "smooth" : "auto", block: "start" });
  window.history.replaceState(null, "", `#${id}`);
};
