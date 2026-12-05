import type { BlockId, WireBlock } from "@mdv/core/protocol";
import { useEffect, useState } from "react";

import { readTree, type HastNode } from "./hast.tsx";

/** One row in the outline rail, in document order. */
export type OutlineEntry = {
  readonly id: string;
  readonly text: string;
  readonly level: number;
};

/** The contract is levels 2 and 3: section and subsection, nothing deeper. */
const LISTED_LEVELS = new Set([2, 3]);

const HEADING = /^h([1-6])$/u;

/** Byte-for-byte the heading's readable text, with runs of space collapsed. */
const textOf = (node: HastNode): string =>
  node.type === "text" ? node.value : (node.children ?? []).map(textOf).join(" ");

const collect = (nodes: readonly HastNode[], found: OutlineEntry[], seen: Set<string>): void => {
  for (const node of nodes) {
    if (node.type !== "element") continue;

    const match = HEADING.exec(node.tagName);
    if (match === null) {
      collect(node.children ?? [], found, seen);
      continue;
    }

    // The document h1 is rendered as h2 (`hast.tsx`), so the rail follows the
    // rendered level: the toolbar owns the page's only h1.
    const level = Number(match[1]) === 1 ? 2 : Number(match[1]);
    const id = node.properties?.id;
    if (typeof id !== "string" || id === "" || seen.has(id)) continue;

    const text = textOf(node).replace(/\s+/gu, " ").trim();
    if (text === "") continue;

    seen.add(id);
    found.push({ id, text, level });
  }
};

/**
 * One row per section heading with an id, in block order. Core's one slugger
 * already made the ids unique, so a duplicate id is dropped rather than won.
 */
export const outlineOf = (
  order: readonly BlockId[],
  blocks: ReadonlyMap<BlockId, WireBlock>,
): readonly OutlineEntry[] => {
  const found: OutlineEntry[] = [];
  const seen = new Set<string>();

  for (const blockId of order) {
    const block = blocks.get(blockId);
    if (block === undefined) continue;
    collect(readTree(block.hast) ?? [], found, seen);
  }

  return found.filter((entry) => LISTED_LEVELS.has(entry.level));
};

/** A heading's viewport top, measured in document order. */
export type OutlinePosition = {
  readonly id: string;
  readonly top: number;
};

/**
 * The last heading at or above the reading line is the section being read.
 * Above the first heading, the first heading is still the section on screen.
 */
export const activeOutlineId = (
  positions: readonly OutlinePosition[],
  line: number,
): string | null => {
  let active: string | null = positions[0]?.id ?? null;

  for (const position of positions) {
    if (position.top > line) break;
    active = position.id;
  }

  return active;
};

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
