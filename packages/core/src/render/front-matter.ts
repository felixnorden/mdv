import { Array as Arr, Option, String as Str } from "effect";
import { parse } from "yaml";

import type { LineRange } from "../model.ts";

const DELIMITER = "---";

export type FrontMatter = {
  readonly title: string | null;
  readonly range: LineRange;
  /** The source with the block replaced by blank lines, so token maps stay aligned. */
  readonly body: string;
  /** The parsed root value, so one parse serves the title and the profile. */
  readonly root: unknown;
};

/**
 * Split a leading YAML front-matter block from the source. The body keeps the
 * source's line numbers because every token map downstream is 1-based on the
 * original file.
 */
export const readFrontMatter = (source: string): FrontMatter | null => {
  const lines = Str.split(source, "\n");
  if (Str.trim(lines[0]) !== DELIMITER) return null;

  const closeIndex = Option.getOrElse(
    Arr.findFirstIndex(lines, (line, index) => index > 0 && Str.trim(line) === DELIMITER),
    () => -1,
  );
  if (closeIndex === -1) return null;

  const range: LineRange = { startLine: 1, endLine: closeIndex + 1 };
  const root = readRoot(Arr.join(lines.slice(1, closeIndex), "\n"));
  return {
    title: readTitle(root),
    range,
    body: `${Str.repeat("\n", range.endLine)}${Arr.join(lines.slice(range.endLine), "\n")}`,
    root,
  };
};

/** A malformed document reads as `null`, never a throw. */
const readRoot = (yaml: string): unknown => {
  try {
    return parse(yaml);
  } catch {
    return null;
  }
};

/** A malformed document or a non-string title reads as "no title", never a throw. */
const readTitle = (root: unknown): string | null => {
  if (root === null || typeof root !== "object" || !("title" in root)) return null;
  return typeof root.title === "string" ? root.title : null;
};
