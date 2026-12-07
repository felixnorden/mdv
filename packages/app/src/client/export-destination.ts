import type { ExportFormat } from "./store.ts";

/**
 * The destination's base name: the displayed stem plus the chosen extension.
 * It lives beside `export-sheet.tsx` rather than inside it so the ported arm
 * names a destination with today's function and not a copy: the React sheet
 * re-exports it, and every reader of the name now reads one implementation.
 */
export const destinationLine = (input: {
  readonly fileName: string;
  readonly format: ExportFormat;
}): string => {
  const dot = input.fileName.lastIndexOf(".");
  const stem = dot <= 0 ? input.fileName : input.fileName.slice(0, dot);
  return `${stem}.${input.format}`;
};
