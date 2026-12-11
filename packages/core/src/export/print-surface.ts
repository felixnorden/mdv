import { Array as Arr } from "effect";

import { pageBoxCss } from "./page-box.ts";
import type { ExportOptions } from "./options.ts";

/**
 * The printed page's own rules, in one order: the preview chrome hidden, the
 * page box, the blocks kept off a boundary, the reading surface's scroll boxes
 * undone, then the role variables the token sheet already declares. No colour
 * literal and no second root.
 */
export const printSurface = (options: ExportOptions): string =>
  Arr.join(
    [
      "@media print {",
      "  header.mdv-toolbar, nav.mdv-toc, .mdv-inspector, .mdv-sheet, .mdv-scrim, .mdv-skip-link, .preview-status { display: none; }",
      "  [data-mdv-actions], [data-mdv-copy-link] { display: none; }",
      `  ${pageBoxCss({ pageSize: options.pageSize, margins: options.margins })}`,
      "  pre { break-inside: avoid; }",
      "  table { break-inside: avoid; }",
      "  figure { break-inside: avoid; }",
      // A fence scrolls on screen; on paper a long line would be clipped and a
      // scrollbar would print. Wrap instead, so the whole line reaches the page.
      "  pre, pre code { white-space: pre-wrap; overflow-wrap: anywhere; }",
      // A wide table scrolls on screen, so the screen's scroll box would print as
      // its scrollport and drop every column past it. Undo the box on paper and
      // let a long token wrap, so the cells reach the page's own edge.
      // The selector is the client's own, and the client wraps its argument in
      // `:where`, so this rule outranks the screen's scroll box here rather than in
      // the screen's own file.
      "  .preview-body > [data-block-id]:has(> :is(table, figure, [data-mdv-diagram])) { overflow: visible; }",
      "  .preview-body th, .preview-body td { overflow-wrap: anywhere; }",
      // The header row keeps room for the copy chip on screen. No chip reaches
      // the page, so the cell returns to the table's own cell padding, and the
      // fallback keeps that padding when a sheet carries no client tokens.
      "  .preview-body table tr:first-child > :last-child { padding-inline-end: var(--mdv-cell-pad-inline, 0.75em); }",
      "  body { background: var(--mdv-background); color: var(--mdv-foreground); }",
      "  .shiki { background: var(--mdv-background); color: var(--mdv-foreground); }",
      "}",
      "",
    ],
    "\n",
  );
