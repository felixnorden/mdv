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
    "  header.mdv-toolbar, nav.mdv-toc, aside.mdv-inspector, .mdv-sheet, .mdv-scrim, .mdv-skip-link, .preview-status { display: none; }",
    "  [data-mdv-actions], [data-mdv-copy-link] { display: none; }",
    `  ${pageBoxCss({ pageSize: options.pageSize, margins: options.margins })}`,
    "  pre { break-inside: avoid; }",
    "  table { break-inside: avoid; }",
    "  figure { break-inside: avoid; }",
    "  body { background: var(--mdv-background); color: var(--mdv-foreground); }",
    "  .shiki { background: var(--mdv-background); color: var(--mdv-foreground); }",
    "}",
    "",
  ].join("\n");
