import { Option, String as Str } from "effect";

import type { ExportFormat } from "./store.ts";

/**
 * The destination's base name: the displayed stem plus the chosen extension.
 * It lives in its own module rather than inside a view so the page
 * names a destination with today's function and not a copy: the React sheet
 * re-exports it, and every reader of the name now reads one implementation.
 */
export const destinationLine = (input: {
  readonly fileName: string;
  readonly format: ExportFormat;
}): string => {
  const dot = Option.getOrElse(Str.lastIndexOf(input.fileName, "."), () => -1);
  const stem = dot <= 0 ? input.fileName : Str.slice(input.fileName, 0, dot);
  return `${stem}.${input.format}`;
};
