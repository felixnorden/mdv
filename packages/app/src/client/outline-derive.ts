/**
 * The outline's derivation, apart from the hooks that measure the live layout.
 * The ported arm imports these functions and no React module.
 */
import type { BlockId, WireBlock } from "@mdv/core/protocol";
import { Array as Arr, String as Str } from "effect";

import { readTree, type HastNode } from "./hast-tree.ts";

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
  node.type === "text" ? node.value : Arr.join(Arr.map(node.children ?? [], textOf), " ");

const collect = (nodes: readonly HastNode[], found: OutlineEntry[], seen: Set<string>): void => {
  for (const node of nodes) {
    if (node.type !== "element") continue;

    const match = HEADING.exec(node.tagName);
    if (match === null) {
      collect(node.children ?? [], found, seen);
      continue;
    }

    // The document h1 is rendered as h2, so the rail follows the
    // rendered level: the toolbar owns the page's only h1.
    const level = Number(match[1]) === 1 ? 2 : Number(match[1]);
    const id = node.properties?.id;
    if (typeof id !== "string" || id === "" || seen.has(id)) continue;

    const text = Str.trim(Str.replace(textOf(node), /\s+/gu, " "));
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

  return Arr.filter(found, (entry) => LISTED_LEVELS.has(entry.level));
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
