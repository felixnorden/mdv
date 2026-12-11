/**
 * The outline's live-layout half, apart from React: how a heading's measured
 * top becomes the reading line's section, and the one watcher that turns a
 * burst of scroll and resize events into a single reading. The React hook in
 * `outline.ts` and the ported rail's mount both wrap `watchOutline`, so the two
 * arms measure the same way.
 */
import { Array as Arr } from "effect";

import { activeOutlineId, type OutlineEntry } from "./outline-derive.ts";

/** How far below the toolbar's bottom edge a heading counts as read. */
export const READING_LINE = 24;

/** A heading's viewport top, or below the line while it is not in the page. */
const headingTop = (id: string): number =>
  document.getElementById(id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY;

/**
 * The active row, measured against the live layout: the last heading at or
 * above the toolbar's bottom edge plus the reading line.
 */
export const activeFromLayout = (entries: readonly OutlineEntry[]): string | null => {
  const toolbar = document.querySelector(".mdv-toolbar");
  const line = (toolbar?.getBoundingClientRect().bottom ?? 0) + READING_LINE;
  const positions = Arr.map(entries, (entry) => ({ id: entry.id, top: headingTop(entry.id) }));
  return activeOutlineId(positions, line);
};

/**
 * The active row, re-measured on scroll and resize. One rAF coalesces a burst
 * of scroll events; a resize re-measures because the frame width can change. An
 * empty outline measures once to `null` and adds no listener.
 */
export const watchOutline = (
  entries: readonly OutlineEntry[],
  onChange: (id: string | null) => void,
): (() => void) => {
  if (entries.length === 0) {
    onChange(null);
    return () => undefined;
  }

  let frame = 0;

  const measure = (): void => {
    frame = 0;
    onChange(activeFromLayout(entries));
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
