import { pageBoxCss } from "./page-box.ts";
import type { ExportOptions } from "./options.ts";

/**
 * The printed page's own rules, in one order: the preview chrome hidden, the
 * page box, the blocks kept off a boundary, then the role variables the token
 * sheet already declares. No colour literal and no second root.
 */
export const printSurface = (options: ExportOptions): string =>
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
    // The header row keeps room for the copy chip on screen. No chip reaches
    // the page, so the cell returns to the table's own cell padding.
    "  .preview-body table tr:first-child > :last-child { padding-inline-end: 0.75em; }",
    "  body { background: var(--mdv-background); color: var(--mdv-foreground); }",
    "  .shiki { background: var(--mdv-background); color: var(--mdv-foreground); }",
    "}",
    "",
  ].join("\n");
