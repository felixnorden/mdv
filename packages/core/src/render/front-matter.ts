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
  const lines = source.split("\n");
  if (lines[0]?.trim() !== DELIMITER) return null;

  const closeIndex = lines.findIndex((line, index) => index > 0 && line.trim() === DELIMITER);
  if (closeIndex === -1) return null;

  const range: LineRange = { startLine: 1, endLine: closeIndex + 1 };
  const root = readRoot(lines.slice(1, closeIndex).join("\n"));
  return {
    title: readTitle(root),
    range,
    body: "\n".repeat(range.endLine) + lines.slice(range.endLine).join("\n"),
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
